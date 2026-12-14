param(
  [string]$ArtifactDir = "C:\Users\danie\.gemini\antigravity\brain\27360495-53b0-47ba-9a01-9d984d488b17",
  [string]$OutDir = "e:\estudos\PWAGame\src\assets\iso"
)

$ErrorActionPreference = "Stop"

Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;

public static class AnimSlicer
{
    private static bool IsStrongMagenta(byte r, byte g, byte b)
    {
        return r > 185 && b > 185 && g < 115 && (r - g) > 85 && (b - g) > 85;
    }

    private static bool IsFloodMagenta(byte r, byte g, byte b)
    {
        int mg = (r + b) / 2 - g;
        return mg > 58 && r > 135 && b > 135 && g < 155;
    }

    private static bool IsEdgeFringe(byte r, byte g, byte b)
    {
        int mg = (r + b) / 2 - g;
        return mg > 36 && r > 105 && b > 105;
    }

    public static Bitmap RemoveMagenta(Bitmap src)
    {
        int w = src.Width, h = src.Height;
        Bitmap dst = new Bitmap(w, h, PixelFormat.Format32bppArgb);
        using (Graphics gr = Graphics.FromImage(dst)) { gr.DrawImage(src, 0, 0, w, h); }

        BitmapData data = dst.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
        int byteCount = Math.Abs(data.Stride) * h;
        byte[] px = new byte[byteCount];
        Marshal.Copy(data.Scan0, px, 0, byteCount);
        int stride = data.Stride;

        bool[] bg = new bool[w * h];
        Queue<int> q = new Queue<int>();

        Action<int, int> trySeed = (x, y) =>
        {
            int idx = y * w + x;
            if (bg[idx]) return;
            int off = y * stride + x * 4;
            if (IsFloodMagenta(px[off + 2], px[off + 1], px[off]))
            {
                bg[idx] = true;
                q.Enqueue(idx);
            }
        };

        for (int x = 0; x < w; x++) { trySeed(x, 0); trySeed(x, h - 1); }
        for (int y = 0; y < h; y++) { trySeed(0, y); trySeed(w - 1, y); }

        int[] dx = { 1, -1, 0, 0 };
        int[] dy = { 0, 0, 1, -1 };

        while (q.Count > 0)
        {
            int cur = q.Dequeue();
            int cx = cur % w, cy = cur / w;
            for (int d = 0; d < 4; d++)
            {
                int nx = cx + dx[d], ny = cy + dy[d];
                if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
                int nidx = ny * w + nx;
                if (bg[nidx]) continue;
                int off = ny * stride + nx * 4;
                if (IsFloodMagenta(px[off + 2], px[off + 1], px[off]))
                {
                    bg[nidx] = true;
                    q.Enqueue(nidx);
                }
            }
        }

        // Enclosed magenta holes (between legs, arms, shield straps)
        for (int y = 0; y < h; y++)
        {
            for (int x = 0; x < w; x++)
            {
                int idx = y * w + x;
                if (bg[idx]) continue;
                int off = y * stride + x * 4;
                if (IsStrongMagenta(px[off + 2], px[off + 1], px[off]))
                {
                    bg[idx] = true;
                    q.Enqueue(idx);
                }
            }
        }
        while (q.Count > 0)
        {
            int cur = q.Dequeue();
            int cx = cur % w, cy = cur / w;
            for (int d = 0; d < 4; d++)
            {
                int nx = cx + dx[d], ny = cy + dy[d];
                if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
                int nidx = ny * w + nx;
                if (bg[nidx]) continue;
                int off = ny * stride + nx * 4;
                if (IsFloodMagenta(px[off + 2], px[off + 1], px[off]))
                {
                    bg[nidx] = true;
                    q.Enqueue(nidx);
                }
            }
        }

        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++)
                if (bg[y * w + x])
                {
                    int off = y * stride + x * 4;
                    px[off] = 0; px[off + 1] = 0; px[off + 2] = 0; px[off + 3] = 0;
                }

        for (int pass = 0; pass < 2; pass++)
        {
            List<int> toClear = new List<int>();
            for (int y = 1; y < h - 1; y++)
            {
                for (int x = 1; x < w - 1; x++)
                {
                    int idx = y * w + x;
                    if (bg[idx]) continue;
                    bool nearBg = bg[idx - 1] || bg[idx + 1] || bg[idx - w] || bg[idx + w];
                    if (!nearBg) continue;
                    int off = y * stride + x * 4;
                    byte b = px[off], g = px[off + 1], r = px[off + 2];
                    if (IsEdgeFringe(r, g, b))
                    {
                        int lum = (r + g + b) / 3;
                        if (lum > 110 || (pass == 0 && ((r + b) / 2 - g) > 48))
                            toClear.Add(idx);
                        else
                        {
                            byte avg = (byte)Math.Min((int)g, 36);
                            px[off] = (byte)Math.Min((int)b, avg + 18);
                            px[off + 1] = avg;
                            px[off + 2] = (byte)Math.Min((int)r, avg + 10);
                        }
                    }
                }
            }
            foreach (int idx in toClear)
            {
                bg[idx] = true;
                int off = (idx / w) * stride + (idx % w) * 4;
                px[off] = 0; px[off + 1] = 0; px[off + 2] = 0; px[off + 3] = 0;
            }
        }

        Marshal.Copy(px, 0, data.Scan0, byteCount);
        dst.UnlockBits(data);
        return dst;
    }

    public static Rectangle FindContentBounds(Bitmap bmp)
    {
        int w = bmp.Width, h = bmp.Height;
        BitmapData data = bmp.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
        int byteCount = Math.Abs(data.Stride) * h;
        byte[] px = new byte[byteCount];
        Marshal.Copy(data.Scan0, px, 0, byteCount);
        int stride = data.Stride;
        bmp.UnlockBits(data);

        int minX = w, minY = h, maxX = -1, maxY = -1;
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++)
                if (px[y * stride + x * 4 + 3] > 24)
                {
                    if (x < minX) minX = x;
                    if (y < minY) minY = y;
                    if (x > maxX) maxX = x;
                    if (y > maxY) maxY = y;
                }
        if (maxX < minX) return new Rectangle(0, 0, 1, 1);
        return new Rectangle(minX, minY, maxX - minX + 1, maxY - minY + 1);
    }

    /**
     * Slices selected (row, col) cells from a grid sheet using ONE shared scale so character
     * proportions never jump between idle, run, guard, and slash frames.
     */
    public static void SliceSelectedCells(
        string srcPath,
        int rows,
        int cols,
        int[] cellRows,
        int[] cellCols,
        string[] outPaths,
        int targetW,
        int targetH,
        bool preserveVerticalOffset
    )
    {
        using (Bitmap sheet = new Bitmap(srcPath))
        {
            int cw = sheet.Width / cols;
            int ch = sheet.Height / rows;
            int n = cellRows.Length;
            Bitmap[] keyed = new Bitmap[n];
            Rectangle[] bounds = new Rectangle[n];
            int maxW = 1, maxH = 1, maxBottom = 0, minTop = ch;

            for (int i = 0; i < n; i++)
            {
                Rectangle cellRect = new Rectangle(cellCols[i] * cw, cellRows[i] * ch, cw, ch);
                using (Bitmap cell = sheet.Clone(cellRect, PixelFormat.Format32bppArgb))
                {
                    keyed[i] = RemoveMagenta(cell);
                    bounds[i] = FindContentBounds(keyed[i]);
                    if (bounds[i].Width > maxW) maxW = bounds[i].Width;
                    if (bounds[i].Height > maxH) maxH = bounds[i].Height;
                    if (bounds[i].Bottom > maxBottom) maxBottom = bounds[i].Bottom;
                    if (bounds[i].Top < minTop) minTop = bounds[i].Top;
                }
            }

            int spanH = preserveVerticalOffset ? Math.Max(maxH, maxBottom - minTop) : maxH;
            float scale = Math.Min((targetW - 10f) / maxW, (targetH - 10f) / spanH);

            for (int i = 0; i < n; i++)
            {
                using (Bitmap outBmp = new Bitmap(targetW, targetH, PixelFormat.Format32bppArgb))
                {
                    using (Graphics g = Graphics.FromImage(outBmp))
                    {
                        g.Clear(Color.Transparent);
                        g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                        g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                        int dw = Math.Max(1, (int)Math.Round(bounds[i].Width * scale));
                        int dh = Math.Max(1, (int)Math.Round(bounds[i].Height * scale));
                        int dx = (targetW - dw) / 2;
                        int liftPx = preserveVerticalOffset ? (int)Math.Round((maxBottom - bounds[i].Bottom) * scale) : 0;
                        int dy = Math.Max(2, targetH - 4 - dh - liftPx);
                        g.DrawImage(keyed[i], new Rectangle(dx, dy, dw, dh), bounds[i], GraphicsUnit.Pixel);
                    }
                    Directory.CreateDirectory(Path.GetDirectoryName(outPaths[i]));
                    outBmp.Save(outPaths[i], ImageFormat.Png);
                }
                keyed[i].Dispose();
            }
        }
    }

    public static void BuildContactSheet(string[] pngPaths, string outPath, int cols, int cellSize)
    {
        int rows = (pngPaths.Length + cols - 1) / cols;
        using (Bitmap sheet = new Bitmap(cols * cellSize, rows * cellSize, PixelFormat.Format32bppArgb))
        using (Graphics g = Graphics.FromImage(sheet))
        {
            for (int y = 0; y < sheet.Height; y += 16)
                for (int x = 0; x < sheet.Width; x += 16)
                    using (Brush br = new SolidBrush(((x / 16 + y / 16) % 2 == 0) ? Color.FromArgb(255, 34, 42, 48) : Color.FromArgb(255, 44, 54, 62)))
                        g.FillRectangle(br, x, y, 16, 16);

            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            using (Pen border = new Pen(Color.FromArgb(80, 255, 255, 255), 1))
            using (Font font = new Font("Consolas", 8, FontStyle.Bold))
            using (Brush textBr = new SolidBrush(Color.FromArgb(230, 240, 248, 255)))
            {
                for (int i = 0; i < pngPaths.Length; i++)
                {
                    if (!File.Exists(pngPaths[i])) continue;
                    int r = i / cols, c = i % cols;
                    int cx = c * cellSize, cy = r * cellSize;
                    g.DrawRectangle(border, cx, cy, cellSize - 1, cellSize - 1);
                    using (Bitmap img = new Bitmap(pngPaths[i]))
                    {
                        float s = Math.Min((cellSize - 12f) / img.Width, (cellSize - 24f) / img.Height);
                        int dw = (int)(img.Width * s), dh = (int)(img.Height * s);
                        g.DrawImage(img, cx + (cellSize - dw) / 2, cy + 4 + (cellSize - 22 - dh) / 2, dw, dh);
                    }
                    g.DrawString(Path.GetFileNameWithoutExtension(pngPaths[i]), font, textBr, cx + 3, cy + cellSize - 15);
                }
            }
            Directory.CreateDirectory(Path.GetDirectoryName(outPath));
            sheet.Save(outPath, ImageFormat.Png);
        }
    }
}
"@

function Find-Raw($prefix) {
  $match = Get-ChildItem -Path $ArtifactDir -Filter "$prefix*.jpg" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if (-not $match) { throw "Missing generated image matching $prefix*.jpg in $ArtifactDir" }
  return $match.FullName
}

$palPath   = Find-Raw "raw_paladin_motion"
$walk1Path = Find-Raw "raw_enemies_walk1"
$walk2Path = Find-Raw "raw_enemies_walk2"

Write-Host "Slicing Paladin motion frames (shared scale across idle/run/guard/attack)..."
# Hand-picked cleanest consistent frames from raw_paladin_motion:
# Idle: R4C1, R4C2 (shield + sword + matching golden-cross shield & plume)
# Run (4 distinct alternating stride phases): R2C1 (wide right stride), R1C2 (low crouch passing), R1C3 (opposite stride push-off), R2C2 (opposite crouch passing)
# Guard Walk (Row 3 - 4 alternating wide/narrow steps with shield braced forward!): R3C1, R3C2, R3C3, R3C4
# Guard Idle: R4C1, R4C2
# Attack (2-frame windup -> slash arc): R4C3, R4C4
$palRows = @(3, 3,   1, 0, 0, 1,   2, 2, 2, 2,   3, 3)
$palCols = @(0, 1,   0, 1, 2, 1,   0, 1, 2, 3,   2, 3)
$palOuts = @(
  "$OutDir\heroes\paladin_idle_f0.png",
  "$OutDir\heroes\paladin_idle_f1.png",
  "$OutDir\heroes\paladin_run_f0.png",
  "$OutDir\heroes\paladin_run_f1.png",
  "$OutDir\heroes\paladin_run_f2.png",
  "$OutDir\heroes\paladin_run_f3.png",
  "$OutDir\heroes\paladin_guard_walk_f0.png",
  "$OutDir\heroes\paladin_guard_walk_f1.png",
  "$OutDir\heroes\paladin_guard_walk_f2.png",
  "$OutDir\heroes\paladin_guard_walk_f3.png",
  "$OutDir\heroes\paladin_attack_f0.png",
  "$OutDir\heroes\paladin_attack_f1.png"
)
[AnimSlicer]::SliceSelectedCells($palPath, 4, 4, $palRows, $palCols, $palOuts, 128, 128, $false)
# Also mirror idle f0/f1 into f2/f3 and guard_idle for clean 2-frame breathing
Copy-Item "$OutDir\heroes\paladin_idle_f0.png" "$OutDir\heroes\paladin_guard_f0.png" -Force
Copy-Item "$OutDir\heroes\paladin_idle_f1.png" "$OutDir\heroes\paladin_guard_f1.png" -Force

Write-Host "Slicing Act 1 monster 4-frame movement cycles..."
$act1 = @(
  @{ name = "slime";  row = 0; lift = $true },
  @{ name = "goblin"; row = 1; lift = $false },
  @{ name = "bat";    row = 2; lift = $true },
  @{ name = "demon";  row = 3; lift = $false }
)
foreach ($m in $act1) {
  $n = $m.name; $r = $m.row
  [AnimSlicer]::SliceSelectedCells($walk1Path, 4, 4, @($r,$r,$r,$r), @(0,1,2,3), @(
    "$OutDir\enemies\${n}_run_f0.png",
    "$OutDir\enemies\${n}_run_f1.png",
    "$OutDir\enemies\${n}_run_f2.png",
    "$OutDir\enemies\${n}_run_f3.png"
  ), 128, 128, $m.lift)
}

Write-Host "Slicing Act 2 monster & Boss Demon 4-frame movement cycles..."
$act2 = @(
  @{ name = "spider";     row = 0; lift = $false; sz = 128 },
  @{ name = "ghost";      row = 1; lift = $true;  sz = 128 },
  @{ name = "wizard";     row = 2; lift = $false; sz = 128 },
  @{ name = "boss_demon"; row = 3; lift = $false; sz = 192 }
)
foreach ($m in $act2) {
  $n = $m.name; $r = $m.row; $sz = $m.sz
  [AnimSlicer]::SliceSelectedCells($walk2Path, 4, 4, @($r,$r,$r,$r), @(0,1,2,3), @(
    "$OutDir\enemies\${n}_run_f0.png",
    "$OutDir\enemies\${n}_run_f1.png",
    "$OutDir\enemies\${n}_run_f2.png",
    "$OutDir\enemies\${n}_run_f3.png"
  ), $sz, $sz, $m.lift)
}

Write-Host "Building animation contact sheet..."
$sheetFrames = @(
  "$OutDir\heroes\paladin_run_f0.png", "$OutDir\heroes\paladin_run_f1.png", "$OutDir\heroes\paladin_run_f2.png", "$OutDir\heroes\paladin_run_f3.png",
  "$OutDir\heroes\paladin_guard_walk_f0.png", "$OutDir\heroes\paladin_guard_walk_f1.png", "$OutDir\heroes\paladin_guard_walk_f2.png", "$OutDir\heroes\paladin_guard_walk_f3.png",
  "$OutDir\heroes\paladin_idle_f0.png", "$OutDir\heroes\paladin_idle_f1.png", "$OutDir\heroes\paladin_attack_f0.png", "$OutDir\heroes\paladin_attack_f1.png",
  "$OutDir\enemies\slime_run_f0.png", "$OutDir\enemies\slime_run_f1.png", "$OutDir\enemies\slime_run_f2.png", "$OutDir\enemies\slime_run_f3.png",
  "$OutDir\enemies\goblin_run_f0.png", "$OutDir\enemies\goblin_run_f1.png", "$OutDir\enemies\goblin_run_f2.png", "$OutDir\enemies\goblin_run_f3.png",
  "$OutDir\enemies\bat_run_f0.png", "$OutDir\enemies\bat_run_f1.png", "$OutDir\enemies\bat_run_f2.png", "$OutDir\enemies\bat_run_f3.png",
  "$OutDir\enemies\demon_run_f0.png", "$OutDir\enemies\demon_run_f1.png", "$OutDir\enemies\demon_run_f2.png", "$OutDir\enemies\demon_run_f3.png",
  "$OutDir\enemies\ghost_run_f0.png", "$OutDir\enemies\ghost_run_f1.png", "$OutDir\enemies\ghost_run_f2.png", "$OutDir\enemies\ghost_run_f3.png",
  "$OutDir\enemies\wizard_run_f0.png", "$OutDir\enemies\wizard_run_f1.png", "$OutDir\enemies\wizard_run_f2.png", "$OutDir\enemies\wizard_run_f3.png",
  "$OutDir\enemies\boss_demon_run_f0.png", "$OutDir\enemies\boss_demon_run_f1.png", "$OutDir\enemies\boss_demon_run_f2.png", "$OutDir\enemies\boss_demon_run_f3.png"
)
$contactPath = Join-Path $ArtifactDir "scratch\contact_sheet_anims.png"
[AnimSlicer]::BuildContactSheet($sheetFrames, $contactPath, 4, 130)
Write-Host "Done! Contact sheet saved to $contactPath"
