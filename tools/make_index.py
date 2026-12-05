# 把頁面原始檔組成 APK 內的 index.html（前面先放本機儲存的轉接層 shim.js）
import pathlib
root = pathlib.Path(__file__).resolve().parent.parent
page = (root / "web" / "case-log.html").read_text(encoding="utf-8")
shim = (root / "web" / "formparse.js").read_text(encoding="utf-8") + "\n" + (root / "web" / "shim.js").read_text(encoding="utf-8")
html = (
    '<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8">'
    '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'
    '<style>[hidden]{display:none!important}html{-webkit-text-size-adjust:100%}</style>'
    '<script>' + shim + '</script></head><body>' + page + '</body></html>'
)
out = root / "app" / "src" / "main" / "assets"
out.mkdir(parents=True, exist_ok=True)
(out / "index.html").write_text(html, encoding="utf-8")
print("index.html", len(html))
