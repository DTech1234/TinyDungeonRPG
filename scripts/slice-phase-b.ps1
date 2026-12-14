param(
  [string]$RootDir = "e:\estudos\PWAGame",
  [string]$OutDir = "e:\estudos\PWAGame\src\assets\iso",
  [string]$ContactOut = "C:\Users\danie\.gemini\antigravity\brain\27360495-53b0-47ba-9a01-9d984d488b17\scratch\contact_sheet_phase_b.png"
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

public static class PhaseBSlicer
{
    private static bool IsStrongMagenta(byte r, byte g, byte b)
    {
        return r > 195 && b > 195 && g < 105 && (r - g) > 100 && (b - g) > 100;
    }

    private static bool IsFloodMagenta(byte r, byte g, byte b)
    {
        int mg = (r + b) / 2 - g;
        return mg > 58 && r > 135 && b > 135 && g < 155;
    }

    private static bool IsEdgeFringe(byte r, byte g, byte b)
    {
        int mg = (r + b) / 2 - g;
        return mg > 38 && r > 108 && b > 108;
    }

    public static Bitmap RemoveMagenta(Bitmap src, bool cleanInteriorHoles)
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

        if (cleanInteriorHoles)
        {
            for (int y = 0; y < h; y++)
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

    public static void SliceGridProps(string srcPath, int rows, int cols, string[] outPaths, int maxW, int maxH, bool[] skipInterior)
    {
        using (Bitmap sheet = new Bitmap(srcPath))
        {
            int cw = sheet.Width / cols;
            int ch = sheet.Height / rows;
            for (int r = 0; r < rows; r++)
            {
                for (int c = 0; c < cols; c++)
                {
                    int idx = r * cols + c;
                    if (idx >= outPaths.Length || string.IsNullOrEmpty(outPaths[idx])) continue;
                    bool cleanHoles = !(skipInterior != null && idx < skipInterior.Length && skipInterior[idx]);
                    Rectangle cellRect = new Rectangle(c * cw, r * ch, cw, ch);
                    using (Bitmap cell = sheet.Clone(cellRect, PixelFormat.Format32bppArgb))
                    using (Bitmap keyed = RemoveMagenta(cell, cleanHoles))
                    {
                        Rectangle b = FindContentBounds(keyed);
                        float scale = Math.Min((float)maxW / b.Width, (float)maxH / b.Height);
                        int dw = Math.Max(1, (int)Math.Round(b.Width * scale));
                        int dh = Math.Max(1, (int)Math.Round(b.Height * scale));
                        using (Bitmap final = new Bitmap(dw, dh, PixelFormat.Format32bppArgb))
                        {
                            using (Graphics g = Graphics.FromImage(final))
                            {
                                g.Clear(Color.Transparent);
                                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                                g.DrawImage(keyed, new Rectangle(0, 0, dw, dh), b, GraphicsUnit.Pixel);
                            }
                            Directory.CreateDirectory(Path.GetDirectoryName(outPaths[idx]));
                            final.Save(outPaths[idx], ImageFormat.Png);
                        }
                    }
                }
            }
        }
    }

    public static void SliceAnimRow(string srcPath, int rows, int cols, int rowIndex, int[] colPick, string[] outPaths, int targetW, int targetH)
    {
        using (Bitmap sheet = new Bitmap(srcPath))
        {
            int cw = sheet.Width / cols;
            int ch = sheet.Height / rows;
            int n = colPick.Length;
            Bitmap[] keyed = new Bitmap[n];
            Rectangle[] bounds = new Rectangle[n];
            int maxW = 1, maxH = 1;

            for (int i = 0; i < n; i++)
            {
                Rectangle cellRect = new Rectangle(colPick[i] * cw, rowIndex * ch, cw, ch);
                using (Bitmap cell = sheet.Clone(cellRect, PixelFormat.Format32bppArgb))
                {
                    keyed[i] = RemoveMagenta(cell, true);
                    bounds[i] = FindContentBounds(keyed[i]);
                    if (bounds[i].Width > maxW) maxW = bounds[i].Width;
                    if (bounds[i].Height > maxH) maxH = bounds[i].Height;
                }
            }

            float scale = Math.Min((targetW - 10f) / maxW, (targetH - 10f) / maxH);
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
                        int dy = targetH - 4 - dh;
                        g.DrawImage(keyed[i], new Rectangle(dx, dy, dw, dh), bounds[i], GraphicsUnit.Pixel);
                    }
                    Directory.CreateDirectory(Path.GetDirectoryName(outPaths[i]));
                    outBmp.Save(outPaths[i], ImageFormat.Png);
                }
                keyed[i].Dispose();
            }
        }
    }

    public static void CutIsoDiamond(string srcPath, Rectangle srcRegion, string outPath, int outW, int outH)
    {
        using (Bitmap src = new Bitmap(srcPath))
        using (Bitmap cropped = new Bitmap(outW, outH, PixelFormat.Format32bppArgb))
        {
            using (Graphics g = Graphics.FromImage(cropped))
            {
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.DrawImage(src, new Rectangle(0, 0, outW, outH), srcRegion, GraphicsUnit.Pixel);
            }
            BitmapData data = cropped.LockBits(new Rectangle(0, 0, outW, outH), ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
            int byteCount = Math.Abs(data.Stride) * outH;
            byte[] px = new byte[byteCount];
            Marshal.Copy(data.Scan0, px, 0, byteCount);
            int stride = data.Stride;
            float hw = outW / 2.0f, hh = outH / 2.0f;
            for (int y = 0; y < outH; y++)
                for (int x = 0; x < outW; x++)
                    if (Math.Abs((x + 0.5f) - hw) / hw + Math.Abs((y + 0.5f) - hh) / hh > 1.015f)
                    {
                        int off = y * stride + x * 4;
                        px[off] = 0; px[off + 1] = 0; px[off + 2] = 0; px[off + 3] = 0;
                    }
            Marshal.Copy(px, 0, data.Scan0, byteCount);
            cropped.UnlockBits(data);
            Directory.CreateDirectory(Path.GetDirectoryName(outPath));
            cropped.Save(outPath, ImageFormat.Png);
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
            using (Brush textBr = new SolidBrush(Color.FromArgb(235, 242, 250, 255)))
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

$villagePath = Join-Path $RootDir "plains_village.png"
$mobPath     = Join-Path $RootDir "monster_ranged_boss.png"
$groundPath  = Join-Path $RootDir "biomes_ground.png"
$forestPath  = Join-Path $RootDir "biome_forest_props.png"
$cavePath    = Join-Path $RootDir "biome_cave_props.png"
$dungeonPath = Join-Path $RootDir "biome_dungeon_props.png"

Write-Host "1. Slicing Plains Village houses & dense vegetation..."
[PhaseBSlicer]::SliceGridProps($villagePath, 3, 3, @(
  "$OutDir\plains\house_thatch.png",
  "$OutDir\plains\house_tile.png",
  "$OutDir\plains\house_ruin.png",
  "$OutDir\plains\bush_flowers.png",
  "$OutDir\plains\tree_pine.png",
  "$OutDir\plains\signpost.png",
  "$OutDir\plains\well.png",
  "$OutDir\plains\cart.png",
  "$OutDir\plains\boulders_berry.png"
), 240, 240, @($false,$false,$false,$false,$false,$false,$false,$false,$false))

Write-Host "2. Slicing bespoke Ranged Monsters, Obsidian Brute, & Rotten Colossus..."
# Goblin Archer: 2 aiming/idle + 2 running
[PhaseBSlicer]::SliceAnimRow($mobPath, 4, 4, 0, @(0, 1, 2, 3), @(
  "$OutDir\enemies\goblin_archer_idle_f0.png",
  "$OutDir\enemies\goblin_archer_idle_f1.png",
  "$OutDir\enemies\goblin_archer_run_f0.png",
  "$OutDir\enemies\goblin_archer_run_f1.png"
), 128, 128)
Copy-Item "$OutDir\enemies\goblin_archer_idle_f0.png" "$OutDir\enemies\goblin_archer_run_f2.png" -Force
Copy-Item "$OutDir\enemies\goblin_archer_run_f1.png" "$OutDir\enemies\goblin_archer_run_f3.png" -Force

# Frost Skeleton Marksman: Cols 0,1,2 all have the icy hood cleanly (skip Col 3 unhooded skull)
[PhaseBSlicer]::SliceAnimRow($mobPath, 4, 4, 1, @(0, 1, 2, 0), @(
  "$OutDir\enemies\bone_archer_idle_f0.png",
  "$OutDir\enemies\bone_archer_idle_f1.png",
  "$OutDir\enemies\bone_archer_run_f0.png",
  "$OutDir\enemies\bone_archer_run_f1.png"
), 128, 128)
Copy-Item "$OutDir\enemies\bone_archer_run_f0.png" "$OutDir\enemies\bone_archer_run_f2.png" -Force
Copy-Item "$OutDir\enemies\bone_archer_idle_f1.png" "$OutDir\enemies\bone_archer_run_f3.png" -Force

# Armored Obsidian Brute (knight)
[PhaseBSlicer]::SliceAnimRow($mobPath, 4, 4, 2, @(0, 1, 2, 3), @(
  "$OutDir\enemies\knight_idle_f0.png",
  "$OutDir\enemies\knight_idle_f1.png",
  "$OutDir\enemies\knight_run_f0.png",
  "$OutDir\enemies\knight_run_f1.png"
), 144, 144)
Copy-Item "$OutDir\enemies\knight_run_f0.png" "$OutDir\enemies\knight_run_f2.png" -Force
Copy-Item "$OutDir\enemies\knight_run_f1.png" "$OutDir\enemies\knight_run_f3.png" -Force

# Rotten Colossus Boss (boss_zombie)
[PhaseBSlicer]::SliceAnimRow($mobPath, 4, 4, 3, @(0, 1, 2, 3), @(
  "$OutDir\enemies\boss_zombie_idle_f0.png",
  "$OutDir\enemies\boss_zombie_idle_f1.png",
  "$OutDir\enemies\boss_zombie_run_f0.png",
  "$OutDir\enemies\boss_zombie_run_f1.png"
), 192, 192)
Copy-Item "$OutDir\enemies\boss_zombie_run_f0.png" "$OutDir\enemies\boss_zombie_run_f2.png" -Force
Copy-Item "$OutDir\enemies\boss_zombie_run_f1.png" "$OutDir\enemies\boss_zombie_run_f3.png" -Force

Write-Host "3. Slicing Forest, Cave, and Dungeon isometric ground diamonds..."
$gBmp = New-Object System.Drawing.Bitmap($groundPath)
$gw = $gBmp.Width; $gh = $gBmp.Height
$gBmp.Dispose()
$qw = [int]($gw / 2); $qh = [int]($gh / 2)
$sw = [int]($qw * 0.72); $sh = [int]($sw / 2)
$px = [int](($qw - $sw) / 2); $py = [int](($qh - $sh) / 2)
$pxAlt = $px + 20; $pyAlt = [int]($qh * 0.52)

# Forest (Top-Left = moss floor, Top-Right = woodland dirt path)
$fx0 = $px; $fy0 = $py
$fx1 = $qw + $px; $fy1 = $py
[PhaseBSlicer]::CutIsoDiamond($groundPath, (New-Object System.Drawing.Rectangle($fx0, $fy0, $sw, $sh)), "$OutDir\forest\floor_0.png", 192, 96)
[PhaseBSlicer]::CutIsoDiamond($groundPath, (New-Object System.Drawing.Rectangle($pxAlt, $pyAlt, $sw, $sh)), "$OutDir\forest\floor_1.png", 192, 96)
[PhaseBSlicer]::CutIsoDiamond($groundPath, (New-Object System.Drawing.Rectangle($fx1, $fy1, $sw, $sh)), "$OutDir\forest\path.png", 192, 96)

# Cave (Bottom-Left = slate stone floor, use shifted + dirt-stone blend for path)
$cx0 = $px; $cy0 = $qh + $py
$cxAlt = $pxAlt; $cyAlt = $qh + [int]($qh * 0.52)
[PhaseBSlicer]::CutIsoDiamond($groundPath, (New-Object System.Drawing.Rectangle($cx0, $cy0, $sw, $sh)), "$OutDir\cave\floor_0.png", 192, 96)
[PhaseBSlicer]::CutIsoDiamond($groundPath, (New-Object System.Drawing.Rectangle($cxAlt, $cyAlt, $sw, $sh)), "$OutDir\cave\floor_1.png", 192, 96)
[PhaseBSlicer]::CutIsoDiamond($groundPath, (New-Object System.Drawing.Rectangle($fx1, $pyAlt, $sw, $sh)), "$OutDir\cave\path.png", 192, 96)

# Dungeon (Bottom-Right = carved castle flagstones)
$dx0 = $qw + $px; $dy0 = $qh + $py
$dxAlt = $qw + $pxAlt; $dyAlt = $qh + [int]($qh * 0.52)
[PhaseBSlicer]::CutIsoDiamond($groundPath, (New-Object System.Drawing.Rectangle($dx0, $dy0, $sw, $sh)), "$OutDir\dungeon\floor_0.png", 192, 96)
[PhaseBSlicer]::CutIsoDiamond($groundPath, (New-Object System.Drawing.Rectangle($dxAlt, $dyAlt, $sw, $sh)), "$OutDir\dungeon\floor_1.png", 192, 96)
[PhaseBSlicer]::CutIsoDiamond($groundPath, (New-Object System.Drawing.Rectangle($dx0, $dyAlt, $sw, $sh)), "$OutDir\dungeon\path.png", 192, 96)

Write-Host "4. Slicing Forest, Cave, and Dungeon props..."
# Forest: skip interior hole cleanup on index 5 (portal arch with glowing soft pink/green interior light)
[PhaseBSlicer]::SliceGridProps($forestPath, 2, 4, @(
  "$OutDir\forest\wall_tree.png",
  "$OutDir\forest\wall_willow.png",
  "$OutDir\forest\column.png",
  "$OutDir\forest\crate.png",
  "$OutDir\forest\fountain.png",
  "$OutDir\forest\stairs.png",
  "$OutDir\forest\decal_mushrooms.png",
  "$OutDir\forest\decal_ferns.png"
), 192, 192, @($false,$false,$false,$false,$false,$true,$false,$false))

[PhaseBSlicer]::SliceGridProps($cavePath, 2, 4, @(
  "$OutDir\cave\wall_crystal.png",
  "$OutDir\cave\wall_cliff.png",
  "$OutDir\cave\column.png",
  "$OutDir\cave\crate.png",
  "$OutDir\cave\fountain.png",
  "$OutDir\cave\stairs.png",
  "$OutDir\cave\decal_crystals.png",
  "$OutDir\cave\decal_rubble.png"
), 192, 192, @($false,$false,$false,$false,$false,$false,$false,$false))

[PhaseBSlicer]::SliceGridProps($dungeonPath, 2, 4, @(
  "$OutDir\dungeon\wall_brick.png",
  "$OutDir\dungeon\wall_torch.png",
  "$OutDir\dungeon\column.png",
  "$OutDir\dungeon\crate.png",
  "$OutDir\dungeon\fountain.png",
  "$OutDir\dungeon\stairs.png",
  "$OutDir\dungeon\banner.png",
  "$OutDir\dungeon\decal_skull.png"
), 192, 192, @($false,$false,$false,$false,$false,$false,$false,$false))

Write-Host "5. Building Phase B verification contact sheet..."
$preview = @(
  "$OutDir\plains\house_thatch.png", "$OutDir\plains\house_tile.png", "$OutDir\plains\house_ruin.png",
  "$OutDir\plains\bush_flowers.png", "$OutDir\plains\tree_pine.png", "$OutDir\plains\signpost.png",
  "$OutDir\plains\well.png", "$OutDir\plains\cart.png", "$OutDir\plains\boulders_berry.png",
  "$OutDir\enemies\goblin_archer_idle_f0.png", "$OutDir\enemies\goblin_archer_run_f0.png",
  "$OutDir\enemies\bone_archer_idle_f0.png", "$OutDir\enemies\bone_archer_run_f0.png",
  "$OutDir\enemies\knight_idle_f0.png", "$OutDir\enemies\knight_run_f0.png",
  "$OutDir\enemies\boss_zombie_idle_f0.png", "$OutDir\enemies\boss_zombie_run_f0.png",
  "$OutDir\forest\floor_0.png", "$OutDir\forest\path.png", "$OutDir\forest\wall_tree.png", "$OutDir\forest\wall_willow.png",
  "$OutDir\forest\column.png", "$OutDir\forest\fountain.png", "$OutDir\forest\stairs.png", "$OutDir\forest\decal_mushrooms.png",
  "$OutDir\cave\floor_0.png", "$OutDir\cave\wall_crystal.png", "$OutDir\cave\wall_cliff.png", "$OutDir\cave\column.png",
  "$OutDir\cave\fountain.png", "$OutDir\cave\stairs.png", "$OutDir\cave\decal_crystals.png",
  "$OutDir\dungeon\floor_0.png", "$OutDir\dungeon\wall_brick.png", "$OutDir\dungeon\wall_torch.png", "$OutDir\dungeon\column.png",
  "$OutDir\dungeon\fountain.png", "$OutDir\dungeon\stairs.png", "$OutDir\dungeon\banner.png", "$OutDir\dungeon\decal_skull.png"
)
[PhaseBSlicer]::BuildContactSheet($preview, $ContactOut, 8, 130)
Write-Host "Done! Contact sheet saved to $ContactOut"
