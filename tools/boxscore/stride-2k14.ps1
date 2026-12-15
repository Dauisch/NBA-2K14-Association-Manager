<#
  Suche nach Spielerwerten in Reihen (nur lesen): je Folge Werte mehrerer Spieler in Aufstellungsreihenfolge,
  gleicher Abstand (Stride, in Byte) zwischen den Spielern. -Folgen "3,0,0,11,2; 0,1,2,5,9"
  Ergebnis: stride-ergebnis.txt neben dem Skript.
#>
param([string]$Folgen, [int]$MaxStride = 2048, [string]$Prozess = 'nba2k14', [int]$MaxTreffer = 60)
$ErrorActionPreference = 'Stop'
$cs = @"
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class Str {
  [DllImport("kernel32.dll", SetLastError=true)] static extern IntPtr OpenProcess(int a, bool b, int pid);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool ReadProcessMemory(IntPtr h, IntPtr addr, byte[] buf, IntPtr size, out IntPtr read);
  [DllImport("kernel32.dll", SetLastError=true)] static extern IntPtr VirtualQueryEx(IntPtr h, IntPtr addr, out MBI m, IntPtr len);
  [StructLayout(LayoutKind.Sequential)] public struct MBI { public IntPtr BaseAddress; public IntPtr AllocationBase; public uint AllocationProtect; public IntPtr RegionSize; public uint State; public uint Protect; public uint Type; }
  static int Get(byte[] b, int p, int w) {
    if (w == 1) return b[p];
    if (w == 2) return BitConverter.ToUInt16(b, p);
    if (w == 4) return BitConverter.ToInt32(b, p);
    float f = BitConverter.ToSingle(b, p); return (f >= 0 && f < 100000 && f == Math.Floor(f)) ? (int)f : -1;
  }
  public static string Find(int pid, int[] seq, int maxStride, int maxHits) {
    IntPtr h = OpenProcess(0x0410, false, pid); var sb = new StringBuilder(); long addr = 0; int hits = 0;
    var count = new Dictionary<string,int>();
    int a = 0; for (int i = 1; i < seq.Length; i++) if (seq[i] > seq[a]) a = i;   // Anker = größter Wert
    int[] widths = { 1, 2, 4, -4 };
    while (addr < 0x7FFFFFFFFFFF) {
      MBI m; if (VirtualQueryEx(h, new IntPtr(addr), out m, new IntPtr(Marshal.SizeOf(typeof(MBI)))) == IntPtr.Zero) break;
      long size = m.RegionSize.ToInt64(), bas = m.BaseAddress.ToInt64();
      bool rw = (m.Protect & 0xCC) != 0 && (m.Protect & 0x100) == 0;
      if (m.State == 0x1000 && rw && size < (512L << 20)) {
        var buf = new byte[size]; IntPtr rd;
        if (ReadProcessMemory(h, m.BaseAddress, buf, new IntPtr(size), out rd)) {
          int n = (int)rd.ToInt64();
          foreach (int w0 in widths) { int w = Math.Abs(w0);
            for (int p = 0; p + w <= n; p += w) {
              if (Get(buf, p, w0) != seq[a]) continue;
              for (int s = w * 2; s <= maxStride; s += w) {
                int start = p - a * s, end = start + (seq.Length - 1) * s;
                if (start < 0 || end + w > n) continue;
                bool ok = true; for (int k = 0; k < seq.Length; k++) if (k != a && Get(buf, start + k * s, w0) != seq[k]) { ok = false; break; }
                if (!ok) continue;
                string key = "w=" + w0 + " stride=" + s; int c; count.TryGetValue(key, out c); count[key] = c + 1;
                if (hits++ < maxHits) sb.AppendLine(string.Format("{0:X} {1}", bas + start, key));
              }
            }
          }
        }
      }
      addr = bas + size; if (size <= 0) break;
    }
    var head = new StringBuilder("Treffer gesamt: " + hits + "\n");
    var keys = new List<KeyValuePair<string,int>>(count); keys.Sort((x, y) => x.Value.CompareTo(y.Value));
    foreach (var kv in keys) head.AppendLine("  " + kv.Key + ": " + kv.Value);
    return head.ToString() + sb.ToString();
  }
}
"@
Add-Type -TypeDefinition $cs
$proc = Get-Process | Where-Object { $_.ProcessName -match $Prozess } | Select-Object -First 1
if (-not $proc) { Write-Host "Prozess '$Prozess' nicht gefunden."; exit 1 }
$out = Join-Path $PSScriptRoot 'stride-ergebnis.txt'; $sb = New-Object System.Text.StringBuilder
foreach ($f in ($Folgen -split ';' | Where-Object { $_.Trim() })) {
  $seq = [int[]]@($f.Trim() -split '[,\s]+' | ForEach-Object { [int]$_ })
  Write-Host "Suche $($seq -join ',') ..."; $t = Get-Date
  [void]$sb.AppendLine("`n=== Folge $($seq -join ',')")
  [void]$sb.AppendLine([Str]::Find($proc.Id, $seq, $MaxStride, $MaxTreffer))
  [void]$sb.AppendLine("Dauer: $([int]((Get-Date) - $t).TotalSeconds) s")
}
[IO.File]::WriteAllText($out, $sb.ToString()); Write-Host "Fertig: $out"
