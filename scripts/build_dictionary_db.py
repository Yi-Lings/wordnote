import csv
import datetime
import os
import sqlite3
import sys


SOURCE = sys.argv[1] if len(sys.argv) > 1 else 'data/ecdict.csv'
OUTPUT = sys.argv[2] if len(sys.argv) > 2 else 'public/assets/databases/dictionary.db'


os.makedirs(os.path.dirname(OUTPUT), exist_ok=True)
if os.path.exists(OUTPUT):
    os.remove(OUTPUT)

connection = sqlite3.connect(OUTPUT)
connection.execute('PRAGMA journal_mode=OFF')
connection.execute('PRAGMA synchronous=OFF')
connection.execute('PRAGMA temp_store=MEMORY')
connection.execute('PRAGMA page_size=4096')
connection.executescript('''
CREATE TABLE meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE entries (
  id INTEGER PRIMARY KEY,
  word TEXT NOT NULL COLLATE NOCASE,
  phonetic TEXT,
  definition TEXT,
  translation TEXT,
  part_of_speech TEXT,
  detail TEXT,
  audio TEXT
);
CREATE UNIQUE INDEX entries_word ON entries(word COLLATE NOCASE);
CREATE INDEX entries_translation ON entries(translation);
CREATE VIRTUAL TABLE entries_fts USING fts5(
  word,
  definition,
  translation,
  content=''
);
''')

connection.executemany('INSERT INTO meta(key, value) VALUES (?, ?)', [
    ('source', 'ECDICT'),
    ('sourceLicense', 'MIT'),
    ('schemaVersion', '1'),
    ('buildDate', datetime.date.today().isoformat()),
])

insert_entry = '''
INSERT OR IGNORE INTO entries(word, phonetic, definition, translation, part_of_speech, detail, audio)
VALUES (?, ?, ?, ?, ?, ?, ?)
'''

count = 0
with open(SOURCE, 'r', encoding='utf-8-sig', newline='') as csv_file:
    reader = csv.DictReader(csv_file)
    batch = []
    for row in reader:
        word = (row.get('word') or '').strip()
        if not word:
            continue
        batch.append((
            word,
            (row.get('phonetic') or '').strip(),
            (row.get('definition') or '').strip(),
            (row.get('translation') or '').strip(),
            (row.get('pos') or '').strip(),
            (row.get('detail') or '').strip(),
            (row.get('audio') or '').strip(),
        ))
        if len(batch) >= 2000:
            connection.executemany(insert_entry, batch)
            count += len(batch)
            batch.clear()
    if batch:
        connection.executemany(insert_entry, batch)
        count += len(batch)

connection.execute('''
INSERT INTO entries_fts(rowid, word, definition, translation)
SELECT id, word, definition, translation FROM entries
''')
connection.commit()
connection.execute('VACUUM')
connection.close()

print(f'Built {OUTPUT} from {count} source rows')
