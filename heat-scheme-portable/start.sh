#!/usr/bin/env bash
# Запуск переносимой версии «Гидравлические схемы» в Linux (и macOS).
# Устанавливать ничего не нужно, кроме Python 3 — он есть почти везде.

set -u

cd "$(dirname "$0")" || exit 1

if command -v python3 >/dev/null 2>&1; then
  PYTHON=python3
elif command -v python >/dev/null 2>&1 && python -c 'import sys; sys.exit(0 if sys.version_info[0] == 3 else 1)' >/dev/null 2>&1; then
  PYTHON=python
else
  echo
  echo "  Для запуска нужен Python 3, а его не нашлось."
  echo
  echo "  Установка:"
  echo "    Debian / Ubuntu:  sudo apt install python3"
  echo "    Fedora:           sudo dnf install python3"
  echo "    Arch:             sudo pacman -S python"
  echo "    openSUSE:         sudo zypper install python3"
  echo
  echo "  Или запустите сервер вручную: python3 -m http.server 5173 --directory app"
  echo
  exit 1
fi

exec "$PYTHON" "serve.py" "app"
