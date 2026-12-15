<#
  Box-Score-Suche im Speicher von NBA 2K14 (nur lesen, nichts wird verändert).
  Ablauf: Spiel beenden, im Box-Score-Bildschirm bleiben, dann in einem zweiten Fenster:
    powershell -ExecutionPolicy Bypass -File scan-2k14.ps1 -Spieler "REB=7 AST=5 STL=1 BLK=0 TO=3 FG=5-10 3P=2-5 PKT=14; REB=4 AST=6 TO=2 FG=8-15 3P=3-7 PKT=21"
  Spieler mit ; trennen (powershell -File erlaubt -Spieler nur einmal). Je Spieler eine Zeile aus dem Box Score, mindestens 2, besser 3 Spieler mit vielen Werten.
  Gesucht werden Stellen, an denen alle Spieler dasselbe Muster haben (gleiche Abstände zwischen den Werten).
  Ergebnis: scan-ergebnis.txt neben diesem Skript.
#>
param([string[]]$Spieler, [int]$Fenster = 48, [string]$Prozess = '2k14')
$ErrorActionPreference = 'Stop'
# powershell -File erlaubt -Spieler nur einmal: Spieler darum mit ; trennen
$Spieler = @($Spieler -split ';' | Where-Object { $_.Trim() })
$cs = @"
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class Mem {
  [DllImport("kernel32.dll", SetLastError=true)] static extern IntPtr OpenProcess(int a, bool b, int pid);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool ReadProcessMemory(IntPtr h, IntPtr addr, byte[] buf, IntPtr size, out IntPtr read);
  [DllImport("kernel32.dll", SetLastError=true)] static extern IntPtr VirtualQueryEx(IntPtr h, IntPtr addr, out MBI m, IntPtr len);
  [StructLayout(LayoutKind.Sequential)] public struct MBI { public IntPtr BaseAddress; public IntPtr AllocationBase; public uint AllocationProtect; public IntPtr RegionSize; public uint State; public uint Protect; public uint Type; }

  // Liefert je Fund einen Schlüssel "Breite|Abstände der Pflichtwerte" -> Adresse des ersten Pflichtwerts.
  // Pflichtwerte = req (Indizes in vals); opt (z. B. PKT, REB) werden nur mitgezählt.
  public static Dictionary<string, List<long>> Scan(int pid, int[] vals, string[] names, int[] req, int win, StringBuilder log, int maxKeys) {
    IntPtr h = OpenProcess(0x0410, false, pid);
    if (h == IntPtr.Zero) throw new Exception("Prozess nicht lesbar (Fehler " + Marshal.GetLastWin32Error() + ")");
    int anchor = req[0]; foreach (int i in req) if (vals[i] > vals[anchor]) anchor = i;
    var res = new Dictionary<string, List<long>>(); long addr = 0, total = 0;
    int[] widths = { 4, -4, 2, 1 }; // -4 = float
    while (addr < 0x7FFFFFFFFFFF) {
      MBI m; if (VirtualQueryEx(h, new IntPtr(addr), out m, new IntPtr(Marshal.SizeOf(typeof(MBI)))) == IntPtr.Zero) break;
      long size = m.RegionSize.ToInt64(), bas = m.BaseAddress.ToInt64();
      bool rw = (m.Protect & 0xCC) != 0 && (m.Protect & 0x100) == 0;
      if (m.State == 0x1000 && rw && size < (512L << 20)) {
        var buf = new byte[size]; IntPtr rd;
        if (ReadProcessMemory(h, m.BaseAddress, buf, new IntPtr(size), out rd)) {
          total += size; int n = (int)rd.ToInt64();
          foreach (int w0 in widths) {
            int w = Math.Abs(w0);
            for (int p = 0; p + w <= n; p += w) {
              if (Get(buf, p, w0) != vals[anchor]) continue;
              var off = new int[vals.Length]; bool ok = true; var used = new HashSet<int>(); used.Add(p);
              for (int j = 0; j < vals.Length && ok; j++) {
                if (j == anchor) { off[j] = 0; continue; }
                off[j] = int.MinValue;
                // nächstgelegene Stelle zuerst
                for (int d = w; d <= win; d += w) {
                  int a = p + d, b = p - d;
                  if (a + w <= n && !used.Contains(a) && Get(buf, a, w0) == vals[j]) { off[j] = d; used.Add(a); break; }
                  if (b >= 0 && !used.Contains(b) && Get(buf, b, w0) == vals[j]) { off[j] = -d; used.Add(b); break; }
                }
                if (off[j] == int.MinValue && Array.IndexOf(req, j) >= 0) ok = false;
              }
              if (!ok) continue;
              int r0 = req[0];
              var key = new StringBuilder(w0.ToString());
              foreach (int j in req) key.Append("|" + names[j] + (off[j] - off[r0]));
              string k = key.ToString();
              List<long> l; if (!res.TryGetValue(k, out l)) { if (res.Count >= maxKeys) continue; l = new List<long>(); res[k] = l; }
              if (l.Count < 8) l.Add(bas + p + off[r0]);
            }
          }
        }
      }
      addr = bas + size; if (size <= 0) break;
    }
    log.AppendLine("Gelesen: " + (total >> 20) + " MB, Muster: " + res.Count);
    return res;
  }
  public static List<string> Common(Dictionary<string, List<long>>[] maps) {
    var r = new List<string>();
    foreach (var k in maps[0].Keys) { bool all = true; for (int i = 1; i < maps.Length; i++) if (!maps[i].ContainsKey(k)) { all = false; break; } if (all) r.Add(k); }
    return r;
  }
  public static string Dump(int pid, long at, int before, int len) {
    IntPtr h = OpenProcess(0x0410, false, pid); var buf = new byte[len]; IntPtr rd;
    if (!ReadProcessMemory(h, new IntPtr(at - before), buf, new IntPtr(len), out rd)) return "(nicht lesbar)";
    var d = new StringBuilder(); for (int k = 0; k < len; k++) d.Append(buf[k].ToString("X2")).Append(k % 32 == 31 ? "\n      " : " ");
    return d.ToString();
  }
  static int Get(byte[] b, int p, int w) {
    if (w == 1) return b[p];
    if (w == 2) return BitConverter.ToUInt16(b, p);
    if (w == 4) return BitConverter.ToInt32(b, p);
    float f = BitConverter.ToSingle(b, p); return (f >= 0 && f < 1000 && f == Math.Floor(f)) ? (int)f : -1;
  }
}
"@
Add-Type -TypeDefinition $cs
if ($Spieler.Count -lt 2) { Write-Host "Bitte mindestens zwei Spieler angeben (-Spieler ""Spieler 1; Spieler 2"")."; exit 1 }
$proc = Get-Process | Where-Object { $_.ProcessName -match $Prozess } | Select-Object -First 1
if (-not $proc) { Write-Host "NBA 2K14 läuft nicht (Prozess mit '$Prozess' im Namen nicht gefunden)."; exit 1 }
$out = Join-Path $PSScriptRoot 'scan-ergebnis.txt'
$sb = New-Object System.Text.StringBuilder
[void]$sb.AppendLine("Prozess: $($proc.ProcessName) ($($proc.Id)), $(Get-Date)")
$parsed = @()
foreach ($sp in $Spieler) {
  $d = [ordered]@{}
  foreach ($tok in ($sp -split '\s+' | Where-Object { $_ })) {
    $k, $v = $tok -split '=', 2; $k = $k.ToUpper()
    if ($v -match '^(\d+)-(\d+)$') { $d["$($k)M"] = [int]$Matches[1]; $d["$($k)A"] = [int]$Matches[2] } else { $d[$k] = [int]$v }
  }
  $parsed += ,$d
}
# Pflichtwerte: bei allen Spielern >= 2 (0 und 1 kommen überall vor), ohne PKT und REB (evtl. nicht gespeichert)
$all = $parsed[0].Keys | Where-Object { $n = $_; ($parsed | Where-Object { $_.Contains($n) -and $_[$n] -ge 2 }).Count -eq $parsed.Count }
$req = @($all | Where-Object { $_ -notin 'PKT', 'REB', 'MIN' })
if ($req.Count -lt 3) { $req = @($all) }
[void]$sb.AppendLine("Pflichtwerte (bei allen Spielern >= 2): $($req -join ', ')")
if ($req.Count -lt 3) { [void]$sb.AppendLine("Zu wenige gemeinsame Werte >= 2. Bitte Spieler mit mehr Statistik wählen."); [IO.File]::WriteAllText($out, $sb.ToString()); Write-Host "Zu wenige Werte, siehe $out"; exit 1 }
$maps = @()
foreach ($d in $parsed) {
  $names = [string[]]@($d.Keys | Where-Object { $d[$_] -ge 2 }); $vals = [int[]]@($names | ForEach-Object { $d[$_] })
  $ri = [int[]]@($req | ForEach-Object { [Array]::IndexOf($names, $_) })
  Write-Host "Suche: $(($names | ForEach-Object { "$_=$($d[$_])" }) -join ' ') ..."
  [void]$sb.Append("Spieler $(($names | ForEach-Object { "$_=$($d[$_])" }) -join ' '): ")
  $maps += ,([Mem]::Scan($proc.Id, $vals, $names, $ri, $Fenster, $sb, 1000000))
}
$common = [Mem]::Common([System.Collections.Generic.Dictionary[string, System.Collections.Generic.List[long]][]]$maps)
[void]$sb.AppendLine("`nMuster bei allen Spielern gleich: $($common.Count)")
foreach ($k in ($common | Select-Object -First 40)) {
  [void]$sb.AppendLine("`n* $k")
  for ($i = 0; $i -lt $maps.Count; $i++) {
    foreach ($a in ($maps[$i][$k] | Select-Object -First 3)) {
      [void]$sb.AppendLine(("  Spieler {0}: {1:X}`n      {2}" -f ($i + 1), $a, [Mem]::Dump($proc.Id, $a, 64, 192)))
    }
  }
}
[IO.File]::WriteAllText($out, $sb.ToString())
Write-Host "Fertig: $out ($($common.Count) gemeinsame Muster)"
