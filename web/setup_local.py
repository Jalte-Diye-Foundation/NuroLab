import getpass

import psycopg
from psycopg import sql

ROLE = "nurolab_web"
DATABASE = "nurolab"


def main():
    admin_password = getpass.getpass("PostgreSQL postgres administrator password: ")
    app_password = getpass.getpass("Choose a password for the local nurolab_web database role: ")
    confirmation = getpass.getpass("Confirm the database role password: ")
    if not app_password or app_password != confirmation:
        raise SystemExit("Passwords must match and cannot be empty.")

    with psycopg.connect(
        host="127.0.0.1",
        port=5432,
        dbname="postgres",
        user="postgres",
        password=admin_password,
        autocommit=True,
    ) as connection:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1 FROM pg_roles WHERE rolname = %s", (ROLE,))
            if cursor.fetchone():
                raise SystemExit(f"Role {ROLE!r} already exists; no changes made.")
            cursor.execute("SELECT 1 FROM pg_database WHERE datname = %s", (DATABASE,))
            if cursor.fetchone():
                raise SystemExit(f"Database {DATABASE!r} already exists; no changes made.")
            cursor.execute(
                sql.SQL("CREATE ROLE {} LOGIN PASSWORD {}").format(
                    sql.Identifier(ROLE), sql.Literal(app_password)
                )
            )
            try:
                cursor.execute(
                    sql.SQL("CREATE DATABASE {} OWNER {}").format(
                        sql.Identifier(DATABASE), sql.Identifier(ROLE)
                    )
                )
            except psycopg.Error:
                print(f"Database creation failed; the role {ROLE!r} still exists.")
                raise
    print("Local database created. Run start_local.py to migrate and start the site.")


if __name__ == "__main__":
    main()
