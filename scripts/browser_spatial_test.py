import http.server,threading,json
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path("dist/viewer-site").resolve()
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a):pass
server=http.server.ThreadingHTTPServer(("127.0.0.1",0),lambda *a,**kw:Quiet(*a,directory=str(root),**kw))
threading.Thread(target=server.serve_forever,daemon=True).start()
try:
    with sync_playwright() as p:
        b=p.chromium.launch(executable_path=r"C:\Program Files\Google\Chrome\Application\chrome.exe",headless=True)
        page=b.new_page(viewport={"width":1440,"height":900})
        errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
        page.goto(f"http://127.0.0.1:{server.server_port}/",wait_until="networkidle")
        page.locator("#terrainToggle").check()
        page.locator("#spatialToggle").check()
        page.locator('.mapButton[data-id="cfg_t49_l176_v2"]').click()
        page.wait_for_function("!document.querySelector('#terrainCanvas').hidden")
        page.evaluate("""()=>{const s=document.querySelector('#mapStage'),r=s.getBoundingClientRect(),c=document.querySelector('#terrainCanvas');s.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:r.left+4.5*r.width/c.width,clientY:r.top+23.5*r.height/c.height}));}""")
        assert "CD:30CC" in page.locator("#terrainInspect").inner_text()
        assert "静的座標条件" in page.locator("#terrainInspect").inner_text()
        assert "下位4bit一致" in page.locator("#terrainInspect").inner_text()
        page.locator("#spatialScope").select_option("all")
        assert page.locator("#spatialResults details").count()==552
        page.locator("#spatialSearch").fill("CD:2E9B")
        assert page.locator("#spatialResults details").count()==1
        page.locator("#spatialResults summary").click()
        assert "新規カタログ候補" in page.locator("#spatialResults summary").inner_text()
        page.locator("#spatialSearch").fill("CD:026E")
        assert "CD:024C" in page.locator("#spatialResults summary").inner_text()
        page.locator("#mapWriteScope").select_option("all")
        assert page.locator("#mapWriteResults details").count()==524
        page.locator("#mapWriteSearch").fill("CD:024C")
        assert page.locator("#mapWriteResults details").count()==1
        assert "$1252 bit7=1" in page.locator("#mapWriteResults summary").inner_text()
        assert not errors,errors
        print(json.dumps({"ok":True,"all_rows":552,"ab_click":True,"new_site_search":True,"page_errors":errors}))
        b.close()
finally:server.shutdown();server.server_close()
