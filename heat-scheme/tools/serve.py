#!/usr/bin/env python3
"""Локальный сервер для переносимой версии «Гидравлические схемы».

Запускается из start.sh. Нужен только Python 3.7+ — никаких пакетов.
Слушает 127.0.0.1 и отдаёт файлы из папки app/.
"""

import functools
import http.server
import mimetypes
import os
import socket
import sys
import threading
import webbrowser

mimetypes.add_type('font/ttf', '.ttf')
mimetypes.add_type('font/otf', '.otf')

PREFERRED_PORT = 5173
PORT_ATTEMPTS = 40


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    """Отдаёт файлы, но не засоряет терминал строкой на каждый запрос."""

    def log_message(self, fmt, *args):
        pass

    def log_error(self, fmt, *args):
        pass


def find_free_port(start):
    for port in range(start, start + PORT_ATTEMPTS):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
            try:
                probe.bind(("127.0.0.1", port))
                return port
            except OSError:
                continue
    return None


def parse_args(argv):
    root = None
    port = PREFERRED_PORT
    open_browser = True
    index = 0
    while index < len(argv):
        arg = argv[index]
        if arg == "--no-browser":
            open_browser = False
        elif arg == "--port" and index + 1 < len(argv):
            index += 1
            try:
                port = int(argv[index])
            except ValueError:
                pass
        elif arg in ("-h", "--help"):
            print("Использование: serve.py [папка] [--port 5173] [--no-browser]")
            sys.exit(0)
        elif not arg.startswith("-") and root is None:
            root = arg
        index += 1
    return root, port, open_browser


def main():
    root_arg, preferred_port, open_browser = parse_args(sys.argv[1:])
    base = os.path.dirname(os.path.abspath(__file__))
    root = os.path.abspath(root_arg) if root_arg else os.path.join(base, "app")

    if not os.path.isfile(os.path.join(root, "index.html")):
        print(f"Не найдена папка с программой: {root}")
        print("Рядом с этим файлом должна лежать папка app с index.html.")
        return 1

    port = find_free_port(preferred_port)
    if port is None:
        print(f"Не удалось найти свободный порт начиная с {preferred_port}.")
        return 1

    handler = functools.partial(QuietHandler, directory=root)
    try:
        httpd = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    except OSError as error:
        print(f"Не удалось запустить сервер на порту {port}: {error}")
        return 1

    url = f"http://localhost:{port}/"
    print()
    print("  Гидравлические схемы теплосети")
    print(f"  Адрес: {url}")
    if port != preferred_port:
        print(f"  Порт {preferred_port} занят, поэтому взят {port}.")
    print()
    print("  Чтобы остановить программу, нажмите Ctrl+C в этом окне.")
    print("  Схема и отчёты сохраняются в файлы .json, .csv, .xlsx, PDF и DXF кнопками в программе.")
    print()

    if open_browser:
        def open_later():
            try:
                webbrowser.open(url)
            except Exception:
                print(f"  Не удалось открыть браузер. Откройте вручную: {url}")

        threading.Timer(0.5, open_later).start()

    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n  Программа остановлена.")
    finally:
        httpd.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
