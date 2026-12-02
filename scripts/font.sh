#!/bin/sh
# Rebuild the font subset from the glyphs actually used in www/. Requires: pip install fonttools brotli
set -e
python3 -c "import glob;t=''.join(open(f,encoding='utf8').read() for f in glob.glob('www/*.html')+glob.glob('www/*.js'));open('/tmp/glyphs.txt','w').write(''.join(sorted(set(c for c in t if ord(c)>0x2e7f)))+'〇一二三四五六七八九十月日秒録°…・、。')"
pyftsubset "${1:-NotoSerifJP-Regular.otf}" --text-file=/tmp/glyphs.txt --unicodes="U+0020-007E,U+00B0,U+00B7,U+2026,U+2013,U+2014" --flavor=woff2 --layout-features='vert,vrt2,kern,palt' --output-file=www/fonts/kikigaki-serif.woff2
