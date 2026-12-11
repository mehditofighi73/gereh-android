from pathlib import Path
import sys
import cairosvg
from PIL import Image
from io import BytesIO

root = Path(__file__).resolve().parents[1]
svg = (root / 'assets/icon.svg').read_bytes()

# Standard PWA icons are generated from the same source artwork.
public_assets = root / 'public/assets'
public_assets.mkdir(parents=True, exist_ok=True)
for size in (192, 512):
    png = cairosvg.svg2png(bytestring=svg, output_width=size, output_height=size)
    Image.open(BytesIO(png)).convert('RGBA').save(
        public_assets / f'icon-{size}.png',
        format='PNG',
        optimize=True,
    )

if '--pwa-only' in sys.argv:
    print('Generated PWA icons (192px and 512px).')
    raise SystemExit(0)

icon_png = cairosvg.svg2png(bytestring=svg, output_width=1024, output_height=1024)
icon = Image.open(BytesIO(icon_png)).convert('RGBA')
android = root / 'android/app/src/main/res'
for density, size in [('mdpi', 48), ('hdpi', 72), ('xhdpi', 96), ('xxhdpi', 144), ('xxxhdpi', 192)]:
    folder = android / f'mipmap-{density}'
    folder.mkdir(parents=True, exist_ok=True)
    icon.resize((size, size), Image.Resampling.LANCZOS).save(folder / 'ic_launcher.png')
    icon.resize((size, size), Image.Resampling.LANCZOS).save(folder / 'ic_launcher_round.png')

folder = android / 'mipmap-anydpi-v26'
folder.mkdir(parents=True, exist_ok=True)
(folder / 'ic_launcher.xml').write_text('''<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="@color/gereh_launcher_background" />\n    <foreground android:drawable="@drawable/gereh_launcher_foreground" />\n</adaptive-icon>\n''')
(folder / 'ic_launcher_round.xml').write_text((folder / 'ic_launcher.xml').read_text())
drawable = android / 'drawable-nodpi'
drawable.mkdir(parents=True, exist_ok=True)
icon.resize((432, 432), Image.Resampling.LANCZOS).save(drawable / 'gereh_launcher_foreground.png')
colors = android / 'values'
colors.mkdir(parents=True, exist_ok=True)
(colors / 'gereh_colors.xml').write_text('''<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="gereh_launcher_background">#0B1120</color>\n</resources>\n''')
print('Generated PWA and Android launcher icons.')
