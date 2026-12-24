#!/usr/bin/env python3
"""E07-B: opt-in private, consistent SQLite backup (including committed WAL).

Never connects to MariaDB or replaces any database. Snapshot contains full
source records, including sensitive information. Do NOT upload the snapshot.
"""
from __future__ import annotations

import argparse
from contextlib import closing
import time
import importlib.util
import json
import os
from pathlib import Path
import shutil
import sqlite3
import stat
import sys
import tempfile

ROOT = Path(__file__).resolve().parent.parent
E07A_SCRIPT = ROOT / 'scripts/mariadb-e07a-readonly-preflight.py'
SPEC = importlib.util.spec_from_file_location('acerttapay_e07a_internal', E07A_SCRIPT)
e07a = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(e07a)


def validate_paths(source: Path, destination: Path) -> None:
    if not source.is_absolute() or not destination.is_absolute():
        raise ValueError('Select absolute source and destination paths.')
    if source.is_symlink() or not source.is_file() or not stat.S_ISREG(source.stat().st_mode):
        raise ValueError('Source must be an existing regular SQLite file, not a symlink.')
    if destination.exists() or destination.is_symlink():
        raise ValueError('Destination already exists; refusing overwrite.')
    if destination.suffix.lower() not in ('.sqlite', '.db'):
        raise ValueError('Snapshot destination must have .sqlite or .db suffix.')
    parent = destination.parent
    if parent.resolve() != parent or not parent.is_dir() or parent.is_symlink():
        raise ValueError('Destination directory must exist and contain no symlink.')
    mode = parent.stat().st_mode & 0o777
    if mode & 0o077 or parent.stat().st_uid != os.getuid():
        raise ValueError('Destination directory must be private (0700), owned by current user.')
    if destination.resolve().is_relative_to(ROOT.resolve()):
        raise ValueError('Never write a private SQLite backup inside the application repository.')
    if source.resolve() == destination.resolve():
        raise ValueError('Source and destination cannot be the same file.')
    # Reserve overhead; this is a warning gate, not a promise of enough space.
    if shutil.disk_usage(parent).free < max(8 * 1024 * 1024, source.stat().st_size * 2):
        raise ValueError('Insufficient space for an isolated SQLite backup.')


def create_snapshot(source: Path, destination: Path, reference: Path = e07a.EXPECTED_SNAPSHOT) -> dict:
    validate_paths(source, destination)
    tmp_fd, tmp_filename = tempfile.mkstemp(prefix='.e07b-snapshot-', suffix='.sqlite', dir=destination.parent)
    os.close(tmp_fd)
    temp_path = Path(tmp_filename)
    os.chmod(temp_path, 0o600)
    try:
        with closing(e07a.sqlite_readonly(source)) as origin:
            # Do NOT hold a read transaction before backup(). SQLite backup
            # handles committed WAL and creates a consistent point-in-time image.
            with closing(sqlite3.connect(temp_path, timeout=15)) as target:
                started = time.monotonic()
                def progress(status, remaining, total):
                    if time.monotonic() - started > 90:
                        raise RuntimeError('Snapshot time limit exceeded; check for active writers.')
                origin.backup(target, pages=256, sleep=0.05, progress=progress)
        report = e07a.inspect(temp_path, reference)
        if report['blockers']:
            raise ValueError('Snapshot integrity/schema failed; refusing to promote copy.')
        # Atomic no-overwrite name publication on the same filesystem.
        os.link(temp_path, destination)
        destination.chmod(0o600)
        return {
            'phase': 'E07-B', 'mode': 'OPT_IN_CONSISTENT_SQLITE_SNAPSHOT',
            'source_filename': source.name, 'snapshot_filename': destination.name,
            'snapshot_size_bytes': destination.stat().st_size,
            'quick_check': report['integrity']['quick_check'],
            'foreign_key_violation_count': report['integrity']['foreign_key_violation_count'],
            'tables': report['counts']['tables'], 'columns': report['counts']['columns'],
            'rows': report['counts']['total_rows'],
            'no_mariadb_connection': True, 'source_not_modified_by_script': True,
            'contains_full_private_data': True,
            'caveat': 'Do not upload/commit this SQLite backup. Final cutover requires frozen writers and reconciliation.'
        }
    finally:
        # Only remove files created by this tool. The published snapshot remains.
        for p in (temp_path, Path(str(temp_path) + '-wal'), Path(str(temp_path) + '-shm'),
                  Path(str(temp_path) + '-journal')):
            if p.is_file() and not p.is_symlink():
                p.unlink()


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description='E07-B optional private snapshot; contains FULL data, never uploads.')
    parser.add_argument('--source', required=True, type=Path)
    parser.add_argument('--destination', required=True, type=Path)
    parser.add_argument('--acknowledge-private-lab-backup', action='store_true',
                        help='Required: confirms destination is secure and this creates a full sensitive SQLite copy.')
    opts = parser.parse_args(argv)
    if not opts.acknowledge_private_lab_backup:
        print('E07B_SNAPSHOT_REFUSED: explicit --acknowledge-private-lab-backup required.', file=sys.stderr)
        return 2
    try:
        result = create_snapshot(opts.source, opts.destination)
    except (OSError, ValueError, RuntimeError, sqlite3.Error) as exc:
        print('E07B_SNAPSHOT_FAIL: ' + str(exc), file=sys.stderr)
        return 2
    print('E07B_SNAPSHOT_PASS' +
          f" tables={result['tables']} rows={result['rows']} FK_violations=0" +
          ' source_writes=0 MariaDB_connections=0')
    print('IMPORTANT: snapshot contains private data; keep it local and never upload or commit.')
    # No report file stored beside snapshot: avoid leaking destination metadata.
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
