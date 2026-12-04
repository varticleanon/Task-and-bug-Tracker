package db

import (
	"context"
	"embed"
	"fmt"
	"sort"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5/pgxpool"
)

//go:embed migrations/*.sql
var MigrationFS embed.FS

type Migrator struct {
	pool *pgxpool.Pool
}

func NewMigrator(pool *pgxpool.Pool) *Migrator {
	return &Migrator{pool: pool}
}

func (m *Migrator) Up(ctx context.Context) error {
	if _, err := m.pool.Exec(ctx, `
		CREATE TABLE IF NOT EXISTS schema_migrations (
			version INT PRIMARY KEY,
			applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
		);
	`); err != nil {
		return fmt.Errorf("failed to ensure schema_migrations table: %w", err)
	}

	files, err := MigrationFS.ReadDir("migrations")
	if err != nil {
		return fmt.Errorf("failed to read migrations: %w", err)
	}

	type migration struct {
		version int
		file    string
	}
	var pending []migration
	for _, f := range files {
		if f.IsDir() || !strings.HasSuffix(f.Name(), ".up.sql") {
			continue
		}
		version, err := strconv.Atoi(strings.Split(f.Name(), "_")[0])
		if err != nil {
			return fmt.Errorf("invalid migration name %s: %w", f.Name(), err)
		}
		pending = append(pending, migration{version: version, file: "migrations/" + f.Name()})
	}
	sort.Slice(pending, func(i, j int) bool { return pending[i].version < pending[j].version })

	// Database lama yang sudah punya tabel users dianggap sudah menjalankan
	// migrasi awal, jadi tandai versi 1 tanpa menjalankan ulang DDL awal.
	var usersExists bool
	if err := m.pool.QueryRow(ctx,
		"SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'users')",
	).Scan(&usersExists); err != nil {
		return fmt.Errorf("failed to check users table: %w", err)
	}
	if usersExists {
		if _, err := m.pool.Exec(ctx,
			"INSERT INTO schema_migrations (version) VALUES (1) ON CONFLICT DO NOTHING",
		); err != nil {
			return fmt.Errorf("failed to mark initial migration: %w", err)
		}
	}

	for _, mig := range pending {
		var applied int
		if err := m.pool.QueryRow(ctx,
			"SELECT COUNT(*) FROM schema_migrations WHERE version = $1", mig.version,
		).Scan(&applied); err != nil {
			return fmt.Errorf("failed to check migration %d: %w", mig.version, err)
		}
		if applied > 0 {
			continue
		}

		sqlBytes, err := MigrationFS.ReadFile(mig.file)
		if err != nil {
			return fmt.Errorf("failed to read %s: %w", mig.file, err)
		}

		tx, err := m.pool.Begin(ctx)
		if err != nil {
			return fmt.Errorf("failed to begin migration %d: %w", mig.version, err)
		}
		if _, err := tx.Exec(ctx, string(sqlBytes)); err != nil {
			_ = tx.Rollback(ctx)
			return fmt.Errorf("failed to execute %s: %w", mig.file, err)
		}
		if _, err := tx.Exec(ctx,
			"INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT DO NOTHING", mig.version,
		); err != nil {
			_ = tx.Rollback(ctx)
			return fmt.Errorf("failed to record migration %d: %w", mig.version, err)
		}
		if err := tx.Commit(ctx); err != nil {
			return fmt.Errorf("failed to commit migration %d: %w", mig.version, err)
		}
	}

	return nil
}
