# Renders design/icon.html into every launcher/store icon size. Requires playwright + Chrome. Output is committed.
import asyncio, os, sys
from playwright.async_api import async_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RES=f'{ROOT}/android/app/src/main/res'
D={'mdpi':1,'hdpi':1.5,'xhdpi':2,'xxhdpi':3,'xxxhdpi':4}
jobs=[]
for d,m in D.items():
    jobs+=[(f'{RES}/mipmap-{d}/ic_launcher.png',int(48*m),'bg=1'),(f'{RES}/mipmap-{d}/ic_launcher_round.png',int(48*m),'bg=1&round=1'),(f'{RES}/mipmap-{d}/ic_launcher_foreground.png',int(108*m),'fg=1'),(f'{RES}/mipmap-{d}/ic_launcher_monochrome.png',int(108*m),'mono=1')]
jobs+=[(f'{ROOT}/fastlane/metadata/android/en-US/images/icon.png',512,'bg=1'),(f'{ROOT}/fastlane/metadata/android/ja-JP/images/icon.png',512,'bg=1'),(f'{ROOT}/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png',1024,'bg=1')]
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path=os.environ.get('CHROME','/usr/bin/google-chrome'))
        for path,s,q in jobs:
            os.makedirs(os.path.dirname(path),exist_ok=True)
            pg=await b.new_page(viewport={'width':s,'height':s})
            await pg.goto(f'file://{ROOT}/design/icon.html?s={s}&{q}')
            await pg.locator('svg').screenshot(path=path,omit_background=True); await pg.close()
        await b.close()
asyncio.run(main()); print('icons written:',len(jobs))
