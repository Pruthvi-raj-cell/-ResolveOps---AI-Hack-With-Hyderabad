\getenv password APP_DB_PASSWORD
CREATE ROLE resolve_app LOGIN PASSWORD :'password';
CREATE EXTENSION IF NOT EXISTS vector;
GRANT CREATE, USAGE ON SCHEMA public TO resolve_app;
