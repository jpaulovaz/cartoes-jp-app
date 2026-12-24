'use strict';
// Fixture integralmente sintetica para testes de compatibilidade E08-I.
const SQL=`
CREATE TABLE app_settings(key TEXT PRIMARY KEY,value TEXT,updated_at TEXT,updated_by_user_id INTEGER);
CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,email TEXT,status TEXT DEFAULT 'active',created_at TEXT);
CREATE TABLE cards(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,name TEXT,active INTEGER DEFAULT 1,due_day INTEGER,close_day INTEGER,holiday_scope TEXT,brand TEXT,last4 TEXT,created_at TEXT, UNIQUE(user_id,name));
CREATE TABLE people(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,active INTEGER DEFAULT 1,status TEXT DEFAULT 'active',is_owner INTEGER DEFAULT 0,profile_kind TEXT,created_at TEXT);
CREATE TABLE friendships(id INTEGER PRIMARY KEY,user_low_id INTEGER,user_high_id INTEGER,status TEXT DEFAULT 'active',created_at TEXT,updated_at TEXT);
CREATE TABLE person_app_links(id INTEGER PRIMARY KEY,owner_user_id INTEGER,person_id INTEGER,linked_user_id INTEGER,created_at TEXT,updated_at TEXT);
CREATE TABLE imports(id INTEGER PRIMARY KEY,user_id INTEGER,card_id INTEGER,month INTEGER,year INTEGER,created_at TEXT,original_filename TEXT);
CREATE TABLE transactions(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,card_id INTEGER,txn_date TEXT,description TEXT,amount_cents INTEGER,card_number TEXT,raw_json TEXT,due_month INTEGER,due_year INTEGER,import_id INTEGER,recurring_rule_id INTEGER,parent_txn_id INTEGER,purchase_category_id INTEGER,created_at TEXT);
CREATE TABLE allocations(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,transaction_id INTEGER,person_id INTEGER,share_cents INTEGER,created_at TEXT, UNIQUE(transaction_id,person_id));
CREATE TABLE purchase_categories(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,name TEXT,normalized_name TEXT,kind TEXT,active INTEGER DEFAULT 1,sort_order INTEGER DEFAULT 0,created_at TEXT,updated_at TEXT,UNIQUE(user_id,normalized_name));
CREATE TABLE closed_months(user_id INTEGER,month INTEGER,year INTEGER);
CREATE TABLE purchase_share_projections(id INTEGER PRIMARY KEY AUTOINCREMENT,owner_user_id INTEGER,owner_txn_id INTEGER,recipient_user_id INTEGER,owner_person_id INTEGER,owner_card_id INTEGER,recipient_txn_id INTEGER,recipient_card_id INTEGER,synthetic_card_id INTEGER,shared_amount_cents INTEGER,state TEXT,duplicate_decision TEXT,duplicate_candidates_json TEXT,manual_snapshot_json TEXT,recipient_snapshot_json TEXT,pending_json TEXT,recipient_created INTEGER DEFAULT 0,category_local_override INTEGER DEFAULT 0,effective_at TEXT,created_at TEXT,updated_at TEXT,UNIQUE(owner_user_id,owner_txn_id,recipient_user_id));
CREATE TABLE purchase_share_events(id INTEGER PRIMARY KEY AUTOINCREMENT,projection_id INTEGER,owner_user_id INTEGER,owner_txn_id INTEGER,recipient_user_id INTEGER,event_type TEXT,before_json TEXT,after_json TEXT,actor_user_id INTEGER,created_at TEXT);
CREATE TABLE purchase_share_synthetic_cards(id INTEGER PRIMARY KEY AUTOINCREMENT,recipient_user_id INTEGER,owner_user_id INTEGER,card_id INTEGER,last4 TEXT,active INTEGER DEFAULT 1,created_at TEXT,updated_at TEXT,UNIQUE(recipient_user_id,owner_user_id));
CREATE TABLE purchase_share_card_mappings(id INTEGER PRIMARY KEY AUTOINCREMENT,recipient_user_id INTEGER,owner_user_id INTEGER,owner_card_id INTEGER,recipient_card_id INTEGER,active INTEGER DEFAULT 1);
CREATE TABLE purchase_share_future_blocks(id INTEGER PRIMARY KEY,owner_user_id INTEGER,recipient_user_id INTEGER,state TEXT);
CREATE TABLE card_statements(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,card_id INTEGER,month INTEGER,year INTEGER,computed_due_date TEXT,override_due_date TEXT,paid_cents INTEGER DEFAULT 0,created_at TEXT,updated_at TEXT,UNIQUE(card_id,month,year));
CREATE TABLE notifications(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,type TEXT,title TEXT,body TEXT,href TEXT,is_read INTEGER,related_type TEXT,related_id INTEGER,created_at TEXT);
CREATE TABLE local_card_shares(id INTEGER PRIMARY KEY,owner_user_id INTEGER,local_card_id INTEGER);
CREATE TABLE local_card_share_entries(id INTEGER PRIMARY KEY,owner_txn_id INTEGER,recipient_txn_id INTEGER);
CREATE TABLE pluggy_financial_links(id INTEGER PRIMARY KEY,user_id INTEGER,local_txn_id INTEGER,state TEXT);
CREATE TABLE pluggy_financial_write_guards(id INTEGER PRIMARY KEY,user_id INTEGER,local_txn_id INTEGER);
`;
module.exports={SQL};
