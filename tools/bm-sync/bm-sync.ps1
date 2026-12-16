<#
  BM-Sync fuer NBA 2K14 (nur lesen, schreibt nie in das Spiel).
  Liest den Box Score des laufenden bzw. letzten Spiels aus dem Speicher von nba2k14.exe
  und stellt ihn der Manager-Seite unter http://127.0.0.1:27014 bereit.
    /status  kurzer Stand (Spiel erkannt, Spielstand, Kennung)
    /box     voller Box Score als JSON
    /debug   Adressen und Rohbytes (zur Fehlersuche)
    /comfy/<port|auto>/...  Durchreiche zu ComfyUI auf 127.0.0.1 (nur von der Manager-Seite; ComfyUI Desktop hat keine
             CORS-Einstellung). Erlaubt: system_stats, upload/image, prompt, history, view, queue, interrupt. auto = 8000, dann 8188.
    POST /roster?name=X_BM.ROS  Roster von der Seite in den Saves-Ordner schreiben (nur von der Manager-Seite,
             nur Namen auf _BM.ROS, alte Datei gleichen Namens wird zu .bak)
  Start: Doppelklick auf "2K14-Sync starten.cmd". Beenden: Fenster schliessen.

  Speicheraufbau (Live-Runden 15.12.2026):
   Statistikblock je Team: 12 Zeiger auf Spielerobjekte (Abstand 0x298), ab +0x50 12 Zeilen x 0x48 (u16):
     +06 OREB +08 DREB +0A AST +0E STL +10 BLK +12 FGA +14 FGM +16 FTA +18 FTM +1A TO +1C PF +20 3PA +22 3PM
     Team B = Team A + 0x11D4. Bekannt: 0x01DF1CD8, sonst Mustersuche.
   Spielertabelle: 24 Eintraege x 0x444 (0-11 Team A, 12-23 Team B), u16 bei -4 = Index,
     +0 u32 Punkte, +0x5C*(v+1) u32 Punkte im Viertel v, +0x32C f32 Spielzeit in Sekunden,
     +0x330 u16 13 = auf dem Feld, +0x258 i16 Plus/Minus. Bekannt: 0x01C574E8, sonst Mustersuche.
   Spielerobjekt: +0 Zeiger Vorname, +4 Zeiger Nachname, +0x0C f32 Groesse cm, +0x14 Zeiger Team.
#>
param([int]$Port = 27014, [string]$Prozess = 'nba2k14', [string]$Abzug = '', [string]$Basis = '01000000')
$ErrorActionPreference = 'Stop'
$cs = @"
using System; using System.IO; using System.Text; using System.Net; using System.Net.Sockets;
using System.Collections.Generic; using System.Diagnostics; using System.Runtime.InteropServices; using System.Threading;

public static class BmSync {
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int a, bool b, int pid);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll")] static extern bool ReadProcessMemory(IntPtr h, IntPtr addr, byte[] buf, IntPtr size, out IntPtr read);
  [DllImport("kernel32.dll")] static extern IntPtr VirtualQueryEx(IntPtr h, IntPtr addr, out MBI m, IntPtr len);
  [StructLayout(LayoutKind.Sequential)] public struct MBI { public IntPtr BaseAddress; public IntPtr AllocationBase; public uint AllocationProtect; public IntPtr RegionSize; public uint State; public uint Protect; public uint Type; }

  const long STAT0 = 0x01DF1CD8, TAB0 = 0x01C574E8; const int TEAMB = 0x11D4, OBJ = 0x298, ROWS = 0x50, ROW = 0x48, ENT = 0x444;
  static IntPtr h = IntPtr.Zero; static int pid = 0; static long stat = 0, tab = 0;
  static string lastJson = null, lastFp = "", lastAt = "", state = "Warte auf NBA 2K14 ...";
  static string dir; static DateTime lastScan = DateTime.MinValue;

  // Test ohne Spiel: Speicherabzug statt Prozess (bm-sync.ps1 -Abzug datei.bin -Basis 01000000)
  static byte[] dump; static long dumpBase;
  public static string FromDump(string file, long bas) {
    dump = File.ReadAllBytes(file); dumpBase = bas; stat = STAT0; tab = TAB0;
    if (!IsStat(stat) || !IsTab(tab)) return "Signatur passt nicht";
    string fp; int a, b; return ReadBox(out fp, out a, out b) + ",\"fp\":\"" + fp + "\"}";
  }
  static byte[] Read(long a, int n) {
    if (dump != null) { if (a < dumpBase || a - dumpBase + n > dump.Length) return null; var d = new byte[n]; Array.Copy(dump, a - dumpBase, d, 0, n); return d; }
    var b = new byte[n]; IntPtr rd; if (h == IntPtr.Zero || !ReadProcessMemory(h, new IntPtr(a), b, new IntPtr(n), out rd) || rd.ToInt64() < n) return null; return b; }
  static int V(byte[] b, int r, int o) { return BitConverter.ToUInt16(b, r + o); }
  static uint U32(long a) { var b = Read(a, 4); return b == null ? 0 : BitConverter.ToUInt32(b, 0); }

  // ---------- Signaturen ----------
  static bool PtrSeq(byte[] b, int p) {
    if (p + 16 > b.Length) return false;
    uint p0 = BitConverter.ToUInt32(b, p); if (p0 < 0x10000) return false;
    for (int k = 1; k < 4; k++) if (BitConverter.ToUInt32(b, p + 4 * k) != p0 + k * OBJ) return false;
    return true;
  }
  static bool IsStat(long a) { var b = Read(a, TEAMB + 16); return b != null && PtrSeq(b, 0) && PtrSeq(b, TEAMB); }
  static bool IsTab(long a) {
    var b = Read(a - 4, 24 * ENT + 4); if (b == null) return false;
    for (int k = 0; k < 24; k++) if (BitConverter.ToUInt16(b, k * ENT) != k) return false;
    return true;
  }
  // Mustersuche ueber alle lesbaren, beschreibbaren Bereiche (falls die festen Adressen nicht passen)
  static void Scan() {
    long addr = 0x10000; long fs = 0, ft = 0;
    while (addr < 0x7FFFFFFF && (fs == 0 || ft == 0)) {
      MBI m; if (VirtualQueryEx(h, new IntPtr(addr), out m, new IntPtr(Marshal.SizeOf(typeof(MBI)))) == IntPtr.Zero) break;
      long bas = m.BaseAddress.ToInt64(), size = m.RegionSize.ToInt64(); if (size <= 0) break;
      bool rw = (m.Protect & 0xCC) != 0 && (m.Protect & 0x100) == 0;
      if (m.State == 0x1000 && rw && size < (256L << 20)) {
        var b = Read(bas, (int)size);
        if (b != null) for (int p = 0; p + 64 < b.Length; p += 4) {
          if (fs == 0 && p + TEAMB + 16 <= b.Length && PtrSeq(b, p) && PtrSeq(b, p + TEAMB)) fs = bas + p;
          if (ft == 0 && BitConverter.ToUInt16(b, p) == 0 && p + 2 * ENT + 2 <= b.Length && BitConverter.ToUInt16(b, p + ENT) == 1 && BitConverter.ToUInt16(b, p + 2 * ENT) == 2 && IsTab(bas + p + 4)) ft = bas + p + 4;
        }
      }
      addr = bas + size;
    }
    if (fs != 0) stat = fs; if (ft != 0) tab = ft;
  }

  static bool Attach() {
    var ps = Process.GetProcessesByName(Prozess);
    if (ps.Length == 0) { if (h != IntPtr.Zero) CloseHandle(h); h = IntPtr.Zero; pid = 0; state = "NBA 2K14 laeuft nicht."; return false; }
    if (ps[0].Id != pid) { if (h != IntPtr.Zero) CloseHandle(h); pid = ps[0].Id; h = OpenProcess(0x0410, false, pid); stat = 0; tab = 0; }
    if (h == IntPtr.Zero) { state = "Kein Lesezugriff auf NBA 2K14."; return false; }
    if (stat == 0 || !IsStat(stat)) { stat = IsStat(STAT0) ? STAT0 : 0; }
    if (tab == 0 || !IsTab(tab)) { tab = IsTab(TAB0) ? TAB0 : 0; }
    if ((stat == 0 || tab == 0) && (DateTime.Now - lastScan).TotalSeconds > 30) { lastScan = DateTime.Now; Scan(); if (stat != 0 && !IsStat(stat)) stat = 0; if (tab != 0 && !IsTab(tab)) tab = 0; }
    if (stat == 0 || tab == 0) { state = "NBA 2K14 laeuft, aber kein Spiel im Speicher (Spiel starten)."; return false; }
    return true;
  }
  public static string Prozess = "nba2k14";

  // ---------- Text ----------
  static string Str(uint p) {
    if (p < 0x10000) return "";
    var b = Read(p, 64); if (b == null) return "";
    bool be = b[0] == 0 && b[1] != 0, le = b[1] == 0 && b[0] != 0 && b[2] != 0 && b[3] == 0;
    string s;
    if (be) s = Encoding.BigEndianUnicode.GetString(b); else if (le) s = Encoding.Unicode.GetString(b); else s = Encoding.GetEncoding(1252).GetString(b);
    int z = s.IndexOf('\0'); if (z >= 0) s = s.Substring(0, z);
    return s.Trim();
  }
  static string J(string s) {
    var sb = new StringBuilder("\"");
    foreach (char c in s) { if (c == '"' || c == '\\') sb.Append('\\').Append(c); else if (c < 32) sb.Append(' '); else sb.Append(c); }
    return sb.Append('"').ToString();
  }
  static string Num(double v) { return v.ToString("0.###", System.Globalization.CultureInfo.InvariantCulture); }

  // ---------- Box Score lesen ----------
  static string ReadBox(out string fp, out int ptsA, out int ptsB) {
    fp = ""; ptsA = 0; ptsB = 0;
    var sb = new StringBuilder("{\"teams\":[");
    uint fh = 2166136261;
    for (int t = 0; t < 2; t++) {
      long blk = stat + t * TEAMB;
      var bs = Read(blk, ROWS + 12 * ROW); var bt = Read(tab + t * 12 * ENT, 12 * ENT);
      if (bs == null || bt == null) return null;
      int tot = 0; var q = new int[4]; int ot1 = 0; var pl = new StringBuilder();
      uint teamPtr = 0;
      for (int k = 0; k < 12; k++) {
        uint obj = BitConverter.ToUInt32(bs, 4 * k);
        if (obj < 0x10000) continue;
        int r = ROWS + k * ROW;
        int e = k * ENT;
        int pts = (int)BitConverter.ToUInt32(bt, e);
        for (int i = 0; i < 4; i++) q[i] += (int)BitConverter.ToUInt32(bt, e + 0x5C * (i + 1));
        { uint o = BitConverter.ToUInt32(bt, e + 0x5C * 5); if (o < 60) ot1 += (int)o; } // vermutlich Verlaengerung (ungeprueft)
        double sec = BitConverter.ToSingle(bt, e + 0x32C); if (double.IsNaN(sec) || sec < 0 || sec > 36000) sec = 0;
        int on = BitConverter.ToUInt16(bt, e + 0x330);
        int fga = V(bs, r, 0x12), fgm = V(bs, r, 0x14), fa = V(bs, r, 0x16), fm = V(bs, r, 0x18), tpa = V(bs, r, 0x20), tpm = V(bs, r, 0x22);
        int ftm = Math.Min(fa, fm), fta = Math.Max(fa, fm);
        int calc = 2 * fgm + tpm + ftm; if (pts > 400 || pts < 0) pts = calc;
        tot += pts;
        var o2 = Read(obj, 0x18); uint fn = 0, ln = 0; float cm = 0;
        if (o2 != null) { fn = BitConverter.ToUInt32(o2, 0); ln = BitConverter.ToUInt32(o2, 4); cm = BitConverter.ToSingle(o2, 0x0C); teamPtr = BitConverter.ToUInt32(o2, 0x14); }
        if (pl.Length > 0) pl.Append(',');
        pl.Append("{\"slot\":").Append(k).Append(",\"first\":").Append(J(Str(fn))).Append(",\"last\":").Append(J(Str(ln)))
          .Append(",\"cm\":").Append(Num(Math.Round(cm, 1))).Append(",\"sec\":").Append(Num(Math.Round(sec, 1))).Append(",\"on\":").Append(on == 13 ? "true" : "false")
          .Append(",\"pts\":").Append(pts).Append(",\"fgm\":").Append(fgm).Append(",\"fga\":").Append(fga).Append(",\"tpm\":").Append(tpm).Append(",\"tpa\":").Append(tpa)
          .Append(",\"ftm\":").Append(ftm).Append(",\"fta\":").Append(fta).Append(",\"oreb\":").Append(V(bs, r, 0x06)).Append(",\"dreb\":").Append(V(bs, r, 0x08))
          .Append(",\"ast\":").Append(Math.Min(V(bs, r, 0x0A), V(bs, r, 0x0C))).Append(",\"stl\":").Append(V(bs, r, 0x0E)).Append(",\"blk\":").Append(V(bs, r, 0x10))
          .Append(",\"tov\":").Append(V(bs, r, 0x1A)).Append(",\"pf\":").Append(V(bs, r, 0x1C)).Append(",\"pm\":").Append(BitConverter.ToInt16(bt, e + 0x258)).Append(",\"raw\":[");
        for (int i = 0; i < ROW; i += 2) pl.Append(i > 0 ? "," : "").Append(BitConverter.ToInt16(bs, r + i));
        pl.Append("]}");
        for (int i = 0; i < 0x24; i++) { fh ^= bs[r + i]; fh *= 16777619; }
      }
      if (t == 0) ptsA = tot; else ptsB = tot;
      if (t > 0) sb.Append(',');
      bool ot = q[0] + q[1] + q[2] + q[3] < tot && q[0] + q[1] + q[2] + q[3] + ot1 == tot;
      sb.Append("{\"pts\":").Append(tot).Append(",\"q\":[").Append(q[0]).Append(',').Append(q[1]).Append(',').Append(q[2]).Append(',').Append(q[3]); if (ot) sb.Append(',').Append(ot1); sb.Append("],\"team\":").Append(teamPtr).Append(",\"players\":[").Append(pl).Append("]}");
    }
    sb.Append("]");
    fp = fh.ToString("X8");
    return sb.ToString();
  }

  static void Poll() {
    try {
      if (!Attach()) return;
      string fp; int a, b; string box = ReadBox(out fp, out a, out b);
      if (box == null) { state = "Speicher nicht lesbar."; stat = 0; tab = 0; return; }
      if (a + b == 0) { state = "Spiel geladen, noch keine Punkte." + (lastJson != null ? " Letztes Spiel bleibt abrufbar." : ""); return; }
      state = "Spiel erkannt: " + a + " : " + b;
      if (fp != lastFp) {
        lastFp = fp; lastAt = DateTime.Now.ToString("s");
        lastJson = box + ",\"fp\":" + J(fp) + ",\"at\":" + J(lastAt) + ",\"score\":[" + a + "," + b + "]}";
        try { File.WriteAllText(Path.Combine(dir, "letztes-spiel.json"), lastJson, Encoding.UTF8); File.WriteAllText(Path.Combine(dir, "letztes-spiel-debug.json"), Debug(), Encoding.UTF8); } catch { }
      }
    } catch (Exception ex) { state = "Fehler: " + ex.Message; }
  }

  static string Debug() {
    bool firstObj = true; var sb = new StringBuilder("{\"pid\":" + pid + ",\"stat\":\"" + stat.ToString("X8") + "\",\"tab\":\"" + tab.ToString("X8") + "\",\"objs\":[");
    if (stat != 0) for (int t = 0; t < 2; t++) for (int k = 0; k < 12; k++) {
      uint obj = U32(stat + t * TEAMB + 4 * k); if (obj < 0x10000) continue;
      var o = Read(obj, 0x40); uint fn = U32(obj), ln = U32(obj + 4);
      var a = Read(fn, 32); var b = Read(ln, 32);
      sb.Append(firstObj ? "" : ","); firstObj = false; sb.Append("{\"obj\":\"").Append(obj.ToString("X8")).Append("\",\"head\":\"").Append(o == null ? "" : BitConverter.ToString(o))
        .Append("\",\"n1\":\"").Append(a == null ? "" : BitConverter.ToString(a)).Append("\",\"n2\":\"").Append(b == null ? "" : BitConverter.ToString(b)).Append("\"}");
    }
    sb.Append("],\"tab\":[");
    if (tab != 0) for (int k = 0; k < 24; k++) {
      var e = Read(tab + k * ENT, ENT); sb.Append(k > 0 ? "," : "").Append("[");
      if (e != null) for (int i = 0; i < ENT; i += 2) sb.Append(i > 0 ? "," : "").Append(BitConverter.ToInt16(e, i));
      sb.Append("]");
    }
    return sb.Append("]}").ToString();
  }

  // ---------- kleiner HTTP-Server nur fuer 127.0.0.1 ----------
  static string Reason(int code) { return code == 200 ? " OK" : code == 204 ? " No Content" : code == 400 ? " Bad Request" : code == 403 ? " Forbidden" : code == 404 ? " Not Found" : code == 502 ? " Bad Gateway" : " Error"; }
  static void SendRaw(NetworkStream ns, int code, string ctype, byte[] data) {
    string head = "HTTP/1.1 " + code + Reason(code) + "\r\nContent-Type: " + ctype + "\r\nCache-Control: no-store\r\n" +
      "Access-Control-Allow-Origin: *\r\nAccess-Control-Allow-Methods: GET, POST, OPTIONS\r\nAccess-Control-Allow-Headers: *\r\n" +
      "Access-Control-Allow-Private-Network: true\r\nContent-Length: " + data.Length + "\r\nConnection: close\r\n\r\n";
    var hb = Encoding.ASCII.GetBytes(head); ns.Write(hb, 0, hb.Length); ns.Write(data, 0, data.Length);
  }
  // ---------- ComfyUI-Durchreiche (Spielerbilder) ----------
  static int comfyPort = 0;
  static bool ComfyAlive(int port) {
    try { var r = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + port + "/system_stats"); r.Timeout = 1500; r.Proxy = null;
      using (var res = (HttpWebResponse)r.GetResponse()) return res.StatusCode == HttpStatusCode.OK; } catch { return false; }
  }
  static int FindComfy() {
    if (comfyPort != 0 && ComfyAlive(comfyPort)) return comfyPort;
    foreach (int p in new[] { 8000, 8188 }) if (ComfyAlive(p)) { comfyPort = p; return p; }
    comfyPort = 0; return 0;
  }
  static readonly string[] COMFY_OK = { "system_stats", "upload/image", "prompt", "history", "view", "queue", "interrupt" };
  static void Comfy(NetworkStream ns, string method, string path, string query, string origin, string ctype, byte[] body) {
    if (!OriginOk(origin)) { Send(ns, 403, "{\"error\":\"Herkunft nicht erlaubt\"}"); return; }
    string[] parts = path.Substring(7).Split(new[] { '/' }, 2);
    string rest = parts.Length > 1 ? parts[1] : "";
    bool ok = false; foreach (var a in COMFY_OK) if (rest == a || rest.StartsWith(a + "/")) ok = true;
    if (!ok || rest.Contains("..")) { Send(ns, 404, "{\"error\":\"nicht erlaubt\"}"); return; }
    int port;
    if (parts[0] == "auto") { port = FindComfy(); if (port == 0) { Send(ns, 502, "{\"error\":\"ComfyUI nicht gefunden (8000, 8188)\"}"); return; } }
    else if (!int.TryParse(parts[0], out port) || port < 1024 || port > 65535) { Send(ns, 400, "{\"error\":\"Port\"}"); return; }
    var req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + port + "/" + rest + (query.Length > 0 ? "?" + query : ""));
    req.Method = method == "POST" ? "POST" : "GET"; req.Timeout = 60000; req.Proxy = null;
    HttpWebResponse res;
    try {
      if (req.Method == "POST") { req.ContentType = ctype.Length > 0 ? ctype : "application/json"; var b = body ?? new byte[0]; req.ContentLength = b.Length; using (var s = req.GetRequestStream()) s.Write(b, 0, b.Length); }
      res = (HttpWebResponse)req.GetResponse();
    } catch (WebException we) {
      res = we.Response as HttpWebResponse;
      if (res == null) { Send(ns, 502, "{\"error\":" + J("ComfyUI auf Port " + port + " nicht erreichbar: " + we.Message) + "}"); return; }
    }
    using (res) { var ms = new MemoryStream(); res.GetResponseStream().CopyTo(ms); SendRaw(ns, (int)res.StatusCode, res.ContentType ?? "application/octet-stream", ms.ToArray()); }
  }
  static void Send(NetworkStream ns, int code, string body) {
    var data = Encoding.UTF8.GetBytes(body);
    string head = "HTTP/1.1 " + code + Reason(code) + "\r\n" +
      "Content-Type: application/json; charset=utf-8\r\nCache-Control: no-store\r\n" +
      "Access-Control-Allow-Origin: *\r\nAccess-Control-Allow-Methods: GET, POST, OPTIONS\r\nAccess-Control-Allow-Headers: *\r\n" +
      "Access-Control-Allow-Private-Network: true\r\nContent-Length: " + data.Length + "\r\nConnection: close\r\n\r\n";
    var hb = Encoding.ASCII.GetBytes(head); ns.Write(hb, 0, hb.Length); ns.Write(data, 0, data.Length);
  }
  static string SavesDir() { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "2K Sports", "NBA 2K14", "Saves"); }
  // Nur die Manager-Seite darf Roster schreiben (fremde Seiten koennten sonst auch an 127.0.0.1 senden)
  static bool OriginOk(string o) { return o == "https://nba-2k14-association-manager.pages.dev" || o.EndsWith(".nba-2k14-association-manager.pages.dev") || o.StartsWith("http://localhost:") || o.StartsWith("http://127.0.0.1:"); }
  const int ROS_SIZE = 2672672;
  /** Roster vom Browser in den Saves-Ordner schreiben: nur Namen auf _BM.ROS, nie fremde Dateien ueberschreiben */
  static void SaveRoster(NetworkStream ns, string query, string origin, byte[] body) {
    if (!OriginOk(origin)) { Send(ns, 403, "{\"error\":\"Herkunft nicht erlaubt\"}"); return; }
    string name = ""; foreach (var kv in query.Split('&')) if (kv.StartsWith("name=")) name = Uri.UnescapeDataString(kv.Substring(5));
    name = Path.GetFileName(name);
    bool okName = name.Length > 7 && name.Length < 120 && name.EndsWith("_BM.ROS", StringComparison.OrdinalIgnoreCase);
    foreach (char ch in name) if (!(char.IsLetterOrDigit(ch) || " _-.()".IndexOf(ch) >= 0)) okName = false;
    if (!okName) { Send(ns, 400, "{\"error\":\"Dateiname muss auf _BM.ROS enden\"}"); return; }
    if (body == null || body.Length != ROS_SIZE) { Send(ns, 400, "{\"error\":\"keine gueltige .ROS (Groesse)\"}"); return; }
    string d = SavesDir(); if (!Directory.Exists(d)) { Send(ns, 404, "{\"error\":\"Saves-Ordner nicht gefunden\"}"); return; }
    string f = Path.Combine(d, name), tmp = f + ".tmp";
    File.WriteAllBytes(tmp, body);
    if (File.Exists(f)) File.Copy(f, f + ".bak", true);
    if (File.Exists(f)) File.Delete(f); File.Move(tmp, f);
    Console.WriteLine(DateTime.Now.ToString("HH:mm:ss") + "  Roster gespeichert: " + f);
    Send(ns, 200, "{\"ok\":true,\"file\":" + J(f) + "}");
  }
  static void Handle(TcpClient c) {
    using (c) {
      c.ReceiveTimeout = 5000; var ns = c.GetStream();
      var head = new MemoryStream(); int last4 = 0; int bt;
      try { while (head.Length < 16384 && (bt = ns.ReadByte()) >= 0) { head.WriteByte((byte)bt); last4 = (last4 << 8) | bt; if (last4 == 0x0D0A0D0A) break; } } catch { return; }
      string req = Encoding.ASCII.GetString(head.ToArray()); string[] lines = req.Split('\n'); string[] first = lines[0].Split(' ');
      if (first.Length < 2) return;
      string[] url = first[1].Split(new[] { '?' }, 2); string path = url[0], query = url.Length > 1 ? url[1] : "";
      int len = 0; string origin = "", ctype = "";
      foreach (var ln in lines) { int k = ln.IndexOf(':'); if (k < 0) continue; string hn = ln.Substring(0, k).Trim().ToLowerInvariant(), hv = ln.Substring(k + 1).Trim();
        if (hn == "content-length") int.TryParse(hv, out len); else if (hn == "origin") origin = hv; else if (hn == "content-type") ctype = hv; }
      if (first[0] == "OPTIONS") { Send(ns, 204, ""); return; }
      byte[] body = null;
      if (first[0] == "POST" && len > 0 && len <= 32 << 20) { body = new byte[len]; int got = 0; try { while (got < len) { int r = ns.Read(body, got, len - got); if (r <= 0) break; got += r; } } catch { } if (got < len) body = null; }
      if (first[0] == "POST" && path == "/roster") {
        try { SaveRoster(ns, query, origin, body); } catch (Exception ex) { Send(ns, 500, "{\"error\":" + J(ex.Message) + "}"); }
        return;
      }
      if (path.StartsWith("/comfy/")) {
        try { Comfy(ns, first[0], path, query, origin, ctype, body); } catch (Exception ex) { Send(ns, 500, "{\"error\":" + J(ex.Message) + "}"); }
        return;
      }
      if (path == "/status" || path == "/") {
        Send(ns, 200, "{\"ok\":true,\"tool\":\"bm-sync\",\"v\":3,\"comfy\":true,\"pid\":" + pid + ",\"state\":" + J(state) + ",\"fp\":" + J(lastFp) + ",\"at\":" + J(lastAt) +
          ",\"game\":" + (lastJson != null ? "true" : "false") + ",\"saves\":" + (Directory.Exists(SavesDir()) ? "true" : "false") + "}");
      } else if (path == "/box") Send(ns, lastJson != null ? 200 : 404, lastJson ?? "{\"error\":\"noch kein Spiel\"}");
      else if (path == "/debug") Send(ns, 200, Debug());
      else Send(ns, 404, "{\"error\":\"unbekannt\"}");
    }
  }

  public static void Run(int port, string folder) {
    dir = folder;
    try { string f = Path.Combine(dir, "letztes-spiel.json"); if (File.Exists(f)) { lastJson = File.ReadAllText(f, Encoding.UTF8); } } catch { }
    var l = new TcpListener(IPAddress.Loopback, port); l.Start();
    Console.WriteLine("BM-Sync laeuft auf http://127.0.0.1:" + port + "  (liest nur aus 2K14; schreibt nur _BM.ROS in den Saves-Ordner; Fenster offen lassen)");
    string shown = "";
    var t = DateTime.MinValue;
    while (true) {
      if ((DateTime.Now - t).TotalSeconds >= 2) { t = DateTime.Now; Poll(); if (state != shown) { shown = state; Console.WriteLine(DateTime.Now.ToString("HH:mm:ss") + "  " + state); } }
      if (l.Pending()) { var c = l.AcceptTcpClient(); try { Handle(c); } catch { } } else Thread.Sleep(50);
    }
  }
}
"@
Add-Type -TypeDefinition $cs
if ($Abzug) { [BmSync]::FromDump((Resolve-Path $Abzug).Path, [Convert]::ToInt64($Basis, 16)); exit }
[BmSync]::Prozess = $Prozess
$host.UI.RawUI.WindowTitle = 'BM-Sync (NBA 2K14)'
[BmSync]::Run($Port, $PSScriptRoot)
