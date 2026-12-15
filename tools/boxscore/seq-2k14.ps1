<#
  Folgen-Suche im Speicher von NBA 2K14 (nur lesen).
  -Folgen "8,10,5,4; 5,5,8,2"  -> sucht jede Folge als 1/2/4-Byte-Ganzzahl oder float,
  mit Abstand (Schritt) 1x, 2x, 3x ... bis -MaxSchritt Feldbreiten zwischen den Werten.
  Ergebnis: seq-ergebnis.txt neben dem Skript.
#>
param([string]$Folgen, [int]$MaxSchritt = 8, [string]$Prozess = 'nba2k14', [int]$MaxTreffer = 40)
$ErrorActionPreference = 'Stop'
$cs = @"
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class Seq {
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
  public static string Find(int pid, int[] seq, int maxStep, int maxHits) {
    IntPtr h = OpenProcess(0x0410, false, pid); var sb = new StringBuilder(); long addr = 0; int hits = 0; var count = new Dictionary<string,int>();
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
            for (int st = 1; st <= maxStep; st++) { int step = st * w; int span = step * (seq.Length - 1);
              for (int p = 0; p + span + w <= n; p += w) {
                bool ok = true; for (int k = 0; k < seq.Length; k++) if (Get(buf, p + k * step, w0) != seq[k]) { ok = false; break; }
                if (!ok) continue;
                string key = "w=" + w0 + " schritt=" + step; int c; count.TryGetValue(key, out c); count[key] = c + 1;
                if (hits++ < maxHits) {
                  sb.AppendLine(string.Format("{0:X} {1}", bas + p, key));
                  int s0 = Math.Max(0, p - 64), s1 = Math.Min(n, p + 192);
                  sb.Append("    "); for (int k = s0; k < s1; k++) sb.Append(buf[k].ToString("X2")).Append((k - s0) % 32 == 31 ? "\n    " : " ");
                  sb.AppendLine();
                }
              }
            }
          }
        }
      }
      addr = bas + size; if (size <= 0) break;
    }
    var head = new StringBuilder("Treffer gesamt: " + hits + "\n");
    foreach (var kv in count) head.AppendLine("  " + kv.Key + ": " + kv.Value);
    return head.ToString() + sb.ToString();
  }
}
"@
Add-Type -TypeDefinition $cs
$proc = Get-Process | Where-Object { $_.ProcessName -match $Prozess } | Select-Object -First 1
if (-not $proc) { Write-Host "Prozess '$Prozess' nicht gefunden."; exit 1 }
$out = Join-Path $PSScriptRoot 'seq-ergebnis.txt'; $sb = New-Object System.Text.StringBuilder
foreach ($f in ($Folgen -split ';' | Where-Object { $_.Trim() })) {
  $seq = [int[]]@($f.Trim() -split '[,\s]+' | ForEach-Object { [int]$_ })
  Write-Host "Suche Folge $($seq -join ',') ..."
  [void]$sb.AppendLine("`n=== Folge $($seq -join ',')")
  [void]$sb.AppendLine([Seq]::Find($proc.Id, $seq, $MaxSchritt, $MaxTreffer))
}
[IO.File]::WriteAllText($out, $sb.ToString()); Write-Host "Fertig: $out"
