"""Entry point for Iskandar TMS (Transportation Management System)."""

from tms.config import DEFAULT_HOST, DEFAULT_PORT
from tms.db import init_db
from tms.router import run_server


def main() -> None:
    init_db(seed=True)
    server = run_server(DEFAULT_HOST, DEFAULT_PORT)
    print(f"Iskandar TMS ishga tushdi: http://{DEFAULT_HOST}:{DEFAULT_PORT}")
    print(f"Driver mobil ilovasi:     http://{DEFAULT_HOST}:{DEFAULT_PORT}/driver")
    print("Demo parol (barcha rollar uchun): 123456")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer to'xtatilmoqda...")
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    main()
