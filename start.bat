@echo off
echo Starting local web server on port 8000...
echo.
echo Once the server starts, you can use cloudflared to expose it:
echo cloudflared tunnel --url http://localhost:8000
echo.
python -m http.server 8000
pause
