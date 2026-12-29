// 테스트 전용: Safari가 쓰는 시스템 WebKit(WKWebView)을 화면 밖 창에서 띄우고 한 줄 JSON으로 제어한다.
import AppKit
import WebKit
final class H: NSObject, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate, WKScriptMessageHandler {
  var view: WKWebView!; var win: NSWindow!; var files: [URL] = []; var dl = URL(fileURLWithPath: NSTemporaryDirectory()); let sid = UUID(); var store: WKWebsiteDataStore!
  func out(_ o: [String: Any]) { let d = try! JSONSerialization.data(withJSONObject: o); FileHandle.standardOutput.write(d + Data([10])) }
  func start() {
    let c = WKWebViewConfiguration(); store = WKWebsiteDataStore(forIdentifier: sid); c.websiteDataStore = store
    let js = "(()=>{const s=(t,a)=>webkit.messageHandlers.log.postMessage(t+' '+[...a].map(x=>x&&x.stack?x.message+' '+x.stack:String(x)).join(' '));for(const k of ['error','warn']){const o=console[k];console[k]=function(){s(k,arguments);o.apply(console,arguments)}}addEventListener('error',e=>s('EXCEPTION',[e.message||'resource']));addEventListener('unhandledrejection',e=>s('REJECTION',[e.reason]))})()"
    c.userContentController.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true)); c.userContentController.add(self, name: "log")
    view = WKWebView(frame: NSRect(x: 0, y: 0, width: 1440, height: 900), configuration: c); view.navigationDelegate = self; view.uiDelegate = self
    win = NSWindow(contentRect: NSRect(x: -20000, y: -20000, width: 1440, height: 900), styleMask: [.borderless], backing: .buffered, defer: false); win.contentView = view; win.orderBack(nil)
    out(["ready": true])
    Thread.detachNewThread { while let l = readLine() { let o = (try? JSONSerialization.jsonObject(with: Data(l.utf8))) as? [String: Any] ?? [:]; DispatchQueue.main.async { self.handle(o) } }; DispatchQueue.main.async { self.quit() } }
  }
  func quit() { win.contentView = nil; view = nil; let id = sid; store = nil; DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { WKWebsiteDataStore.remove(forIdentifier: id) { _ in exit(0) } }; DispatchQueue.main.asyncAfter(deadline: .now() + 3) { exit(0) } }
  func handle(_ o: [String: Any]) {
    let id = o["id"] as? Int ?? 0
    switch o["cmd"] as? String {
    case "goto": view.load(URLRequest(url: URL(string: o["url"] as! String)!)); out(["id": id])
    case "files": files = (o["files"] as! [String]).map { URL(fileURLWithPath: $0) }; out(["id": id])
    case "downloads": dl = URL(fileURLWithPath: o["dir"] as! String); out(["id": id])
    case "shot": view.takeSnapshot(with: nil) { i, _ in let b = i.flatMap { $0.tiffRepresentation }.flatMap { NSBitmapImageRep(data: $0) }?.representation(using: .png, properties: [:]); self.out(["id": id, "value": b?.base64EncodedString() ?? ""]) }
    case "eval": view.callAsyncJavaScript("const r = await (0,eval)(code); return JSON.stringify(r === undefined ? null : r)", arguments: ["code": o["code"] as! String], in: nil, in: .page) { r in
      switch r { case .success(let v): self.out(["id": id, "value": v as? String ?? "null"]); case .failure(let e): let u = (e as NSError).userInfo; self.out(["id": id, "error": "\(u["WKJavaScriptExceptionMessage"] ?? e.localizedDescription)"]) } }
    default: quit() }
  }
  func userContentController(_ u: WKUserContentController, didReceive m: WKScriptMessage) { out(["log": "\(m.body)"]) }
  func webView(_ w: WKWebView, runOpenPanelWith p: WKOpenPanelParameters, initiatedByFrame f: WKFrameInfo, completionHandler h: @escaping ([URL]?) -> Void) { h(files) }
  func webView(_ w: WKWebView, runBeforeUnloadConfirmPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler h: @escaping (Bool) -> Void) { h(true) }
  func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler h: @escaping (WKNavigationActionPolicy) -> Void) { h(a.shouldPerformDownload ? .download : .allow) }
  func webView(_ w: WKWebView, navigationAction a: WKNavigationAction, didBecome d: WKDownload) { d.delegate = self }
  func download(_ d: WKDownload, decideDestinationUsing r: URLResponse, suggestedFilename n: String, completionHandler h: @escaping (URL?) -> Void) { h(dl.appendingPathComponent(n)) }
  func download(_ d: WKDownload, didFailWithError e: Error, resumeData: Data?) { out(["log": "DOWNLOAD \(e.localizedDescription)"]) }
}
let app = NSApplication.shared; app.setActivationPolicy(.prohibited); let host = H(); DispatchQueue.main.async { host.start() }; app.run()
