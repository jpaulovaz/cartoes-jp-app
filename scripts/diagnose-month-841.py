#!/usr/bin/env python3
"""Diagnostico somente leitura da lista mensal (nao mede a renderizacao no browser)."""
import argparse
import sqlite3
import sys
import time
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description='Diagnostico somente leitura da competencia /month')
    parser.add_argument('--db', required=True, help='Caminho do banco SQLite de Pre-Producao')
    parser.add_argument('--user', required=True, type=int)
    parser.add_argument('--month', required=True, type=int)
    parser.add_argument('--year', required=True, type=int)
    args = parser.parse_args()
    if not (args.user > 0 and 1 <= args.month <= 12 and 2000 <= args.year <= 2100):
        parser.error('Usuario ou competencia invalida')
    if not Path(args.db).is_file():
        parser.error('Arquivo SQLite nao encontrado')
    # uri percent-encoded para suportar caminhos com espacos e garantir modo ro.
    conn = sqlite3.connect(Path(args.db).resolve().as_uri() + '?mode=ro', uri=True, timeout=5)
    try:
        conn.execute('PRAGMA query_only=ON')
        queries = {
          'transacoes_da_competencia': (
            '''SELECT COUNT(*) FROM transactions t
               LEFT JOIN imports i ON i.id=t.import_id AND i.user_id=t.user_id
               WHERE t.user_id=? AND COALESCE(t.due_month,i.month)=?
                 AND COALESCE(t.due_year,i.year)=?''', (args.user,args.month,args.year)),
          'transacoes_totais_do_usuario': (
            'SELECT COUNT(*) FROM transactions WHERE user_id=?', (args.user,)),
          'compras_recebidas_da_competencia': (
            '''SELECT COUNT(DISTINCT t.id) FROM transactions t
               LEFT JOIN imports i ON i.id=t.import_id AND i.user_id=t.user_id
               JOIN purchase_share_projections p ON p.recipient_user_id=t.user_id AND p.recipient_txn_id=t.id
               WHERE t.user_id=? AND COALESCE(t.due_month,i.month)=?
                 AND COALESCE(t.due_year,i.year)=?''', (args.user,args.month,args.year))
        }
        print('ACERTTAPAY 8.4.1 - DIAGNOSTICO MONTH SOMENTE LEITURA')
        for label, (sql, parameters) in queries.items():
            t0 = time.perf_counter()
            n = conn.execute(sql, parameters).fetchone()[0]
            elapsed = (time.perf_counter()-t0)*1000
            print(f'{label}={int(n)} tempo_sql_ms={elapsed:.1f}')
        print('PLANO_SQL_DA_LISTA_MENSAL:')
        sql, parameters = queries['transacoes_da_competencia']
        for row in conn.execute('EXPLAIN QUERY PLAN ' + sql, parameters):
            print('  ' + str(row[3]))
        print('STATUS=READ_ONLY; sem escrita, sem valores financeiros ou identificadores bancarios')
    finally:
        conn.close()


if __name__ == '__main__':
    try:
        main()
    except sqlite3.Error as error:
        print(f'BLOQUEADO: SQLite nao pode concluir o diagnostico: {type(error).__name__}',file=sys.stderr)
        sys.exit(2)
