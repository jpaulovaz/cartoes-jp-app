#!/usr/bin/env python3
"""Remove old finance-only source files from an incremental ZIP installation.

Dry-run is the default. Only the pinned pre-production manifest is accepted.
Git installations should use the tracked deletions from `git pull` instead.
"""
import argparse
from pathlib import Path
import sys

CONFIRM = 'RETIRE_PREPROD_FINANCE_FILES_8_1_5'
ROOT = Path(__file__).resolve().parent.parent
MANIFEST = ROOT / 'DELETE_FILES_8.1.5.txt'


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--environment', choices=['preprod'], required=True)
    p.add_argument('--execute', action='store_true')
    p.add_argument('--confirm', default='')
    args = p.parse_args()
    if args.execute and args.confirm != CONFIRM:
        p.error(f'--execute requires --confirm {CONFIRM}')
    if not args.execute and args.confirm:
        p.error('--confirm can only accompany --execute')
    entries = [s.strip() for s in MANIFEST.read_text().splitlines() if s.strip() and not s.startswith('#')]
    if len(entries) != len(set(entries)):
        raise ValueError('Duplicated manifest entries')
    targets = []
    for rel in entries:
        candidate = ROOT / rel
        if rel.startswith('/') or '..' in Path(rel).parts or candidate.is_symlink() or not candidate.resolve().is_relative_to(ROOT.resolve()):
            raise ValueError(f'Unsafe path in manifest: {rel}')
        if candidate.exists() and not candidate.is_file():
            raise ValueError(f'Unexpected non-file path in manifest: {rel}')
        targets.append((rel,candidate))
    print(f'Mode: {"execute" if args.execute else "dry-run"}; environment: preprod; root: {ROOT}')
    found = 0
    for rel, candidate in targets:
        exists = candidate.is_file()
        print(f'{"REMOVE" if args.execute and exists else "WOULD_REMOVE" if exists else "ABSENT"}: {rel}')
        if exists:
            found += 1
            if args.execute:
                candidate.unlink()
    print(f'{found}/{len(targets)} legacy files {"removed" if args.execute else "found"}.')
    return 0

if __name__ == '__main__':
    try:
        sys.exit(main())
    except Exception as error:
        print(f'ERROR: {error}', file=sys.stderr)
        sys.exit(1)
