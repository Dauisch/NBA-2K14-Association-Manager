<#
  Differenzsuche im Speicher von NBA 2K14 (nur lesen).
  Im Spiel pausieren und nacheinander aufrufen:
    diff-2k14.ps1 -Schritt 1   # Schnappschuss A (Spieler X hat z. B. 0 Punkte)
    diff-2k14.ps1 -Schritt 2   # nachdem NUR Spieler X gepunktet hat: Schnappschuss B, Vergleich A->B
    diff-2k14.ps1 -Schritt 3   # nach einer Szene OHNE Punkte von X: Schnappschuss C, Vergleich B->C
  -Delta = um wie viel sich der Wert A->B ändern soll (z. B. 2). Schritt 2 behält nur Bytes, die sich
  um genau Delta (1/2/4 Byte, float) oder in einem Bitfeld geändert haben; Schritt 3 behält davon nur die
  unveränderten. Ergebnis: diff-ergebnis.txt. Schnappschüsse liegen in diff-A.bin usw. (groß, danach löschen).
#>
param([int]$Schritt, [int]$Delta = 2, [string]$Prozess = 'nba2k14')
$ErrorActionPreference = 'Stop'
$cs = @"
using System; using System.IO; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class Snap {
  [DllImport("kernel32.dll", SetLastError=true)] static extern IntPtr OpenProcess(int a, bool b, int pid);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool ReadProcessMemory(IntPtr h, IntPtr addr, byte[] buf, IntPtr size, out IntPtr read);
  [DllImport("kernel32.dll", SetLastError=true)] static extern IntPtr VirtualQueryEx(IntPtr h, IntPtr addr, out MBI m, IntPtr len);
  [StructLayout(LayoutKind.Sequential)] public struct MBI { public IntPtr BaseAddress; public IntPtr AllocationBase; public uint AllocationProtect; public IntPtr RegionSize; public uint State; public uint Protect; public uint Type; }
  // Datei: wiederholt [long Adresse][int Länge][Bytes]
  public static long Take(int pid, string file) {
    IntPtr h = OpenProcess(0x0410, false, pid); long addr = 0, total = 0;
    using (var w = new BinaryWriter(File.Create(file))) {
      while (addr < 0x7FFFFFFFFFFF) {
        MBI m; if (VirtualQueryEx(h, new IntPtr(addr), out m, new IntPtr(Marshal.SizeOf(typeof(MBI)))) == IntPtr.Zero) break;
        long size = m.RegionSize.ToInt64(), bas = m.BaseAddress.ToInt64();
        bool rw = (m.Protect & 0xCC) != 0 && (m.Protect & 0x100) == 0;
        if (m.State == 0x1000 && rw && size < (512L << 20)) {
          var buf = new byte[size]; IntPtr rd;
          if (ReadProcessMemory(h, m.BaseAddress, buf, new IntPtr(size), out rd)) { int n = (int)rd.ToInt64(); w.Write(bas); w.Write(n); w.Write(buf, 0, n); total += n; }
        }
        addr = bas + size; if (size <= 0) break;
      }
    }
    return total;
  }
  static Dictionary<long, byte[]> Load(string file) {
    var d = new Dictionary<long, byte[]>();
    using (var r = new BinaryReader(File.OpenRead(file))) while (r.BaseStream.Position < r.BaseStream.Length) { long a = r.ReadInt64(); int n = r.ReadInt32(); d[a] = r.ReadBytes(n); }
    return d;
  }
  // Kandidaten A->B: Wert um delta gestiegen (u8/u16/u32/float) oder Bitfeld (Differenz ist delta * 2^k innerhalb von 32 Bit)
  public static List<string> Diff(string fa, string fb, int delta) {
    var A = Load(fa); var B = Load(fb); var res = new List<string>();
    foreach (var kv in A) {
      byte[] b; if (!B.TryGetValue(kv.Key, out b)) continue; byte[] a = kv.Value; int n = Math.Min(a.Length, b.Length);
      for (int p = 0; p + 4 <= n; p += 4) {
        uint x = BitConverter.ToUInt32(a, p), y = BitConverter.ToUInt32(b, p); if (x == y) continue;
        long d = (long)y - (long)x; string kind = null;
        for (int k = 0; k < 4 && kind == null; k++) if (a[p+k] != b[p+k] && b[p+k] - a[p+k] == delta) kind = "u8+" + k;
        if (kind == null && ((ushort)(y) - (ushort)(x)) == delta) kind = "u16";
        if (kind == null && ((ushort)(y >> 16) - (ushort)(x >> 16)) == delta) kind = "u16+2";
        if (kind == null && d == delta) kind = "u32";
        if (kind == null) { float fx = BitConverter.ToSingle(a, p), fy = BitConverter.ToSingle(b, p); if (fy - fx == delta && fx >= 0 && fx < 200 && fx == Math.Floor(fx)) kind = "f32"; }
        if (kind == null) { for (int s = 1; s < 31; s++) if (d == ((long)delta << s)) { kind = "bit<<" + s; break; } }
        if (kind != null) res.Add(string.Format("{0:X} {1} {2:X8}->{3:X8}", kv.Key + p, kind, x, y));
      }
    }
    return res;
  }
  public static List<string> Keep(List<string> cand, string fb, string fc) {
    var B = Load(fb); var C = Load(fc); var res = new List<string>();
    foreach (var line in cand) {
      long ad = Convert.ToInt64(line.Split(' ')[0], 16);
      foreach (var kv in B) { long off = ad - kv.Key; if (off < 0 || off + 4 > kv.Value.Length) continue;
        byte[] c; if (!C.TryGetValue(kv.Key, out c) || off + 4 > c.Length) break;
        if (BitConverter.ToUInt32(kv.Value, (int)off) == BitConverter.ToUInt32(c, (int)off)) res.Add(line); break; }
    }
    return res;
  }
}
"@
Add-Type -TypeDefinition $cs
$proc = Get-Process | Where-Object { $_.ProcessName -match $Prozess } | Select-Object -First 1
if (-not $proc) { Write-Host "Prozess '$Prozess' nicht gefunden."; exit 1 }
$dir = $PSScriptRoot; $out = Join-Path $dir 'diff-ergebnis.txt'; $cand = Join-Path $dir 'diff-kandidaten.txt'
$f = @{1 = 'diff-A.bin'; 2 = 'diff-B.bin'; 3 = 'diff-C.bin'}
$mb = [Snap]::Take($proc.Id, (Join-Path $dir $f[$Schritt])) / 1MB
Write-Host ("Schnappschuss {0}: {1:N0} MB" -f $Schritt, $mb)
if ($Schritt -eq 2) {
  $list = [Snap]::Diff((Join-Path $dir $f[1]), (Join-Path $dir $f[2]), $Delta)
  [IO.File]::WriteAllLines($cand, [string[]]$list)
  Write-Host "Kandidaten A->B (+$Delta): $($list.Count)"
  [IO.File]::WriteAllText($out, "A->B +$Delta`: $($list.Count) Kandidaten`n" + (($list | Select-Object -First 300) -join "`n"))
}
if ($Schritt -eq 3) {
  $list = [System.Collections.Generic.List[string]]([IO.File]::ReadAllLines($cand))
  $keep = [Snap]::Keep($list, (Join-Path $dir $f[2]), (Join-Path $dir $f[3]))
  Write-Host "Davon unverändert B->C: $($keep.Count)"
  [IO.File]::WriteAllText($out, "B->C unverändert: $($keep.Count)`n" + (($keep | Select-Object -First 500) -join "`n"))
}
