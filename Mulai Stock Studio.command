#!/bin/zsh
# Klik dua kali file ini untuk menjalankan Stock Studio.
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:$HOME/.local/bin:$PATH"
[ -d node_modules ] || npm install
(sleep 4 && open "http://localhost:3210") &
npm run dev
