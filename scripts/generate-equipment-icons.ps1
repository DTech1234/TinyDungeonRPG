param(
  [string]$OutDir = "e:\estudos\PWAGame\src\assets\iso\icons",
  [string]$PreviewOut = "C:\Users\danie\.gemini\antigravity\brain\27360495-53b0-47ba-9a01-9d984d488b17\scratch\contact_sheet_equipment_icons.png"
)

$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;

public static class GearIconArtist
{
    private static Color Hex(string h, int a = 255)
    {
        int v = Convert.ToInt32(h.TrimStart('#'), 16);
        return Color.FromArgb(a, (v >> 16) & 255, (v >> 8) & 255, v & 255);
    }

    private static Bitmap MakeIcon(Action<Graphics> drawHiRes)
    {
        using (Bitmap hi = new Bitmap(128, 128, PixelFormat.Format32bppArgb))
        {
            using (Graphics g = Graphics.FromImage(hi))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.Clear(Color.Transparent);
                drawHiRes(g);
            }
            Bitmap outBmp = new Bitmap(64, 64, PixelFormat.Format32bppArgb);
            using (Graphics g = Graphics.FromImage(outBmp))
            {
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.DrawImage(hi, 0, 0, 64, 64);
            }
            return outBmp;
        }
    }

    private static void DrawSparkle(Graphics g, float x, float y, float r, Color c)
    {
        using (SolidBrush br = new SolidBrush(c))
        {
            PointF[] pts = {
                new PointF(x, y - r), new PointF(x + r * 0.25f, y - r * 0.25f),
                new PointF(x + r, y), new PointF(x + r * 0.25f, y + r * 0.25f),
                new PointF(x, y + r), new PointF(x - r * 0.25f, y + r * 0.25f),
                new PointF(x - r, y), new PointF(x - r * 0.25f, y - r * 0.25f)
            };
            g.FillPolygon(br, pts);
        }
    }

    private static void DrawGlow(Graphics g, float cx, float cy, float r, Color c)
    {
        using (GraphicsPath gp = new GraphicsPath())
        {
            gp.AddEllipse(cx - r, cy - r, r * 2, r * 2);
            using (PathGradientBrush pgb = new PathGradientBrush(gp))
            {
                pgb.CenterColor = c;
                pgb.SurroundColors = new Color[] { Color.FromArgb(0, c) };
                g.FillEllipse(pgb, cx - r, cy - r, r * 2, r * 2);
            }
        }
    }

    // --- PALADIN WEAPONS (0..6 matching ItemCatalog.PALADIN_WEAPONS 1-to-1!) ---
    public static Bitmap RenderPaladinWeapon(int tier)
    {
        return MakeIcon(g =>
        {
            Color outlineCol = Hex("#141826");
            if (tier == 2) DrawGlow(g, 68, 56, 46, Color.FromArgb(90, 90, 225, 110));
            else if (tier == 3) DrawGlow(g, 68, 56, 48, Color.FromArgb(120, 75, 190, 255));
            else if (tier == 4) DrawGlow(g, 68, 56, 50, Color.FromArgb(135, 255, 105, 45));
            else if (tier == 5) DrawGlow(g, 68, 56, 52, Color.FromArgb(145, 255, 215, 75));
            else if (tier == 6) DrawGlow(g, 68, 56, 56, Color.FromArgb(165, 200, 105, 255));

            GraphicsState st = g.Save();
            g.TranslateTransform(64, 64);
            g.RotateTransform(42);

            if (tier == 2)
            {
                // Tier 2: Oaken War Mace (flanged emerald-steel mace head on oak haft!)
                using (Pen op = new Pen(outlineCol, 7) { LineJoin = LineJoin.Round })
                using (LinearGradientBrush haft = new LinearGradientBrush(new Point(-6, -10), new Point(6, 50), Hex("#b87c42"), Hex("#5c3818")))
                {
                    g.DrawRectangle(op, -5, -10, 10, 56);
                    g.FillRectangle(haft, -5, -10, 10, 56);
                }
                // Flanged steel & emerald-gem mace head
                PointF[] head = {
                    new PointF(0, -52), new PointF(14, -40), new PointF(26, -34),
                    new PointF(18, -16), new PointF(22, -6), new PointF(8, -2),
                    new PointF(-8, -2), new PointF(-22, -6), new PointF(-18, -16),
                    new PointF(-26, -34), new PointF(-14, -40)
                };
                using (Pen op = new Pen(outlineCol, 7) { LineJoin = LineJoin.Round })
                using (LinearGradientBrush steel = new LinearGradientBrush(new Point(-24, -52), new Point(24, -2), Hex("#e4f5e8"), Hex("#5a7c6c")))
                {
                    g.DrawPolygon(op, head);
                    g.FillPolygon(steel, head);
                }
                using (SolidBrush gem = new SolidBrush(Hex("#46e885")))
                using (Pen op = new Pen(outlineCol, 3))
                {
                    g.DrawEllipse(op, -8, -32, 16, 16);
                    g.FillEllipse(gem, -8, -32, 16, 16);
                }
                // Pommel
                using (Pen op = new Pen(outlineCol, 5))
                using (SolidBrush gold = new SolidBrush(Hex("#d6a442")))
                {
                    g.DrawEllipse(op, -8, 42, 16, 12);
                    g.FillEllipse(gold, -8, 42, 16, 12);
                }
            }
            else if (tier == 5)
            {
                // Tier 5: Sunforged Warhammer (radiant golden paladin hammer!)
                using (Pen op = new Pen(outlineCol, 7) { LineJoin = LineJoin.Round })
                using (LinearGradientBrush haft = new LinearGradientBrush(new Point(-6, -10), new Point(6, 52), Hex("#5886d8"), Hex("#1b316b")))
                {
                    g.DrawRectangle(op, -5, -14, 10, 62);
                    g.FillRectangle(haft, -5, -14, 10, 62);
                }
                // Hammer head block
                PointF[] hHead = {
                    new PointF(-28, -46), new PointF(28, -46), new PointF(32, -32),
                    new PointF(28, -14), new PointF(-28, -14), new PointF(-32, -32)
                };
                using (Pen op = new Pen(outlineCol, 7) { LineJoin = LineJoin.Round })
                using (LinearGradientBrush gold = new LinearGradientBrush(new Point(-30, -46), new Point(30, -14), Hex("#fff6ba"), Hex("#c97e18")))
                {
                    g.DrawPolygon(op, hHead);
                    g.FillPolygon(gold, hHead);
                }
                // Top spike
                PointF[] spike = { new PointF(0, -60), new PointF(9, -46), new PointF(-9, -46) };
                using (Pen op = new Pen(outlineCol, 5) { LineJoin = LineJoin.Round })
                using (SolidBrush br = new SolidBrush(Hex("#fff4be")))
                {
                    g.DrawPolygon(op, spike);
                    g.FillPolygon(br, spike);
                }
                // Radiant blue core gem
                using (SolidBrush gem = new SolidBrush(Hex("#6ce0ff")))
                using (Pen op = new Pen(outlineCol, 3))
                {
                    g.DrawRectangle(op, -7, -37, 14, 14);
                    g.FillRectangle(gem, -7, -37, 14, 14);
                }
                using (Pen op = new Pen(outlineCol, 5))
                using (SolidBrush gold = new SolidBrush(Hex("#ffd65a")))
                {
                    g.DrawEllipse(op, -9, 44, 18, 12);
                    g.FillEllipse(gold, -9, 44, 18, 12);
                }
            }
            else
            {
                // Sword tiers: 0 Shortsword, 1 Iron Broadsword, 3 Sapphire Runeblade, 4 Crimson Flamebrand, 6 Astral Greatsword
                float len = tier == 0 ? 38 : tier == 1 ? 46 : tier == 6 ? 56 : 52;
                float bw = tier == 0 ? 7 : tier == 6 ? 12 : 9.5f;
                Color bTop = Hex("#f2f6ff"), bBot = Hex("#7e94b2"), guardCol = Hex("#c99d44"), gripCol = Hex("#5c3a21");
                if (tier == 0) { bTop = Hex("#e6dcc8"); bBot = Hex("#8a7d68"); guardCol = Hex("#a87b43"); }
                else if (tier == 3) { bTop = Hex("#e6faff"); bBot = Hex("#3c92e8"); guardCol = Hex("#ffd85e"); gripCol = Hex("#1d4599"); }
                else if (tier == 4) { bTop = Hex("#fff0b5"); bBot = Hex("#e03c28"); guardCol = Hex("#ffb838"); gripCol = Hex("#5e1720"); }
                else if (tier == 6) { bTop = Hex("#ffffff"); bBot = Hex("#9a52ff"); guardCol = Hex("#ffe070"); gripCol = Hex("#34186b"); }

                PointF[] blade = tier == 4
                    ? new PointF[] {
                        new PointF(0, -len), new PointF(bw, -len + 14), new PointF(bw * 0.7f, -len + 26),
                        new PointF(bw * 1.15f, -len + 36), new PointF(bw * 0.85f, 16),
                        new PointF(-bw * 0.85f, 16), new PointF(-bw * 1.15f, -len + 36),
                        new PointF(-bw * 0.7f, -len + 26), new PointF(-bw, -len + 14)
                    }
                    : new PointF[] {
                        new PointF(0, -len), new PointF(bw, -len + 14), new PointF(bw * 0.85f, 16),
                        new PointF(-bw * 0.85f, 16), new PointF(-bw, -len + 14)
                    };

                using (Pen op = new Pen(outlineCol, 7) { LineJoin = LineJoin.Round })
                using (LinearGradientBrush fill = new LinearGradientBrush(new Point(-12, (int)-len), new Point(12, 16), bTop, bBot))
                {
                    g.DrawPolygon(op, blade);
                    g.FillPolygon(fill, blade);
                }
                // Center highlight ridge
                using (Pen ridge = new Pen(Color.FromArgb(200, 255, 255, 255), 2.5f))
                    g.DrawLine(ridge, 0, -len + 10, 0, 12);

                // Crossguard (fancier wings for higher tiers)
                float gw = tier >= 3 ? 22 : 16;
                PointF[] guard = tier >= 3
                    ? new PointF[] { new PointF(-gw, 11), new PointF(0, 15), new PointF(gw, 11), new PointF(gw - 4, 21), new PointF(0, 24), new PointF(-gw + 4, 21) }
                    : new PointF[] { new PointF(-gw, 14), new PointF(gw, 14), new PointF(gw, 22), new PointF(-gw, 22) };
                using (Pen op = new Pen(outlineCol, 6) { LineJoin = LineJoin.Round })
                using (SolidBrush gb = new SolidBrush(guardCol))
                using (SolidBrush grip = new SolidBrush(gripCol))
                {
                    g.DrawRectangle(op, -4.5f, 22, 9, 22);
                    g.FillRectangle(grip, -4.5f, 22, 9, 22);
                    g.DrawPolygon(op, guard);
                    g.FillPolygon(gb, guard);
                    g.DrawEllipse(op, -8, 42, 16, 13);
                    g.FillEllipse(gb, -8, 42, 16, 13);
                }
                if (tier >= 3)
                {
                    Color gemCol = tier == 3 ? Hex("#5ee4ff") : tier == 4 ? Hex("#ff5838") : Hex("#e89eff");
                    using (SolidBrush gem = new SolidBrush(gemCol))
                    using (Pen op = new Pen(outlineCol, 2.5f))
                    {
                        g.DrawEllipse(op, -5, 13, 10, 10);
                        g.FillEllipse(gem, -5, 13, 10, 10);
                    }
                }
            }
            g.Restore(st);

            if (tier >= 3) DrawSparkle(g, 96, 30, 10, Hex("#ffffff"));
            if (tier >= 5) DrawSparkle(g, 34, 92, 8, Hex("#ffe680"));
            if (tier == 6) DrawSparkle(g, 32, 34, 9, Hex("#e6a8ff"));
        });
    }

    private struct ArmorTheme
    {
        public Color main1, main2, cloth, trim, glow;
        public ArmorTheme(Color m1, Color m2, Color c, Color t, Color g) { main1 = m1; main2 = m2; cloth = c; trim = t; glow = g; }
    }

    // --- ARMOR PALETTES (match ItemCatalog.ARMOR_CATALOG 1-to-1!) ---
    private static readonly ArmorTheme[] ArmorThemes = {
        new ArmorTheme(Hex("#b8824e"), Hex("#6b4423"), Hex("#8c5c34"), Hex("#d4a462"), Color.FromArgb(0, 0, 0, 0)),       // 0 Leather
        new ArmorTheme(Hex("#dce4ef"), Hex("#718096"), Hex("#52637d"), Hex("#c9bea6"), Color.FromArgb(0, 0, 0, 0)),       // 1 Iron
        new ArmorTheme(Hex("#cce8d4"), Hex("#4e785c"), Hex("#2e9c56"), Hex("#f2c85b"), Color.FromArgb(85, 80, 225, 130)), // 2 Warden Green
        new ArmorTheme(Hex("#e2eeff"), Hex("#5a7bb0"), Hex("#2c74ed"), Hex("#ffd860"), Color.FromArgb(110, 85, 185, 255)),// 3 Cobalt Royal
        new ArmorTheme(Hex("#d6cedc"), Hex("#585266"), Hex("#cc2838"), Hex("#ffb845"), Color.FromArgb(120, 255, 85, 85)), // 4 Crimson Guard
        new ArmorTheme(Hex("#fff6ba"), Hex("#c27e18"), Hex("#7c38d6"), Hex("#fff8cc"), Color.FromArgb(145, 255, 210, 85)),// 5 Sunforged Gold/Mythic
    };

    public static Bitmap RenderHelmet(int tier)
    {
        var th = ArmorThemes[Math.Min(tier, ArmorThemes.Length - 1)];
        return MakeIcon(g =>
        {
            if (th.glow.A > 0) DrawGlow(g, 64, 64, 52, th.glow);
            Color outCol = Hex("#141826");

            // Plume / crest for tier >= 2
            if (tier >= 2)
            {
                PointF[] plume = { new PointF(62, 16), new PointF(90, 12), new PointF(104, 34), new PointF(84, 36), new PointF(70, 28) };
                using (Pen op = new Pen(outCol, 6) { LineJoin = LineJoin.Round })
                using (SolidBrush cb = new SolidBrush(th.cloth))
                {
                    g.DrawPolygon(op, plume);
                    g.FillPolygon(cb, plume);
                }
            }

            // Winged crown accents for tier 3 & 5
            if (tier == 3 || tier == 5)
            {
                PointF[] wingL = { new PointF(34, 50), new PointF(14, 24), new PointF(28, 34), new PointF(18, 44), new PointF(34, 64) };
                PointF[] wingR = { new PointF(94, 50), new PointF(114, 24), new PointF(100, 34), new PointF(110, 44), new PointF(94, 64) };
                using (Pen op = new Pen(outCol, 5) { LineJoin = LineJoin.Round })
                using (SolidBrush tb = new SolidBrush(th.trim))
                {
                    g.DrawPolygon(op, wingL); g.FillPolygon(tb, wingL);
                    g.DrawPolygon(op, wingR); g.FillPolygon(tb, wingR);
                }
            }

            // Helmet dome
            PointF[] dome = {
                new PointF(64, 22), new PointF(92, 34), new PointF(98, 70),
                new PointF(88, 102), new PointF(64, 108), new PointF(40, 102),
                new PointF(30, 70), new PointF(36, 34)
            };
            using (Pen op = new Pen(outCol, 7) { LineJoin = LineJoin.Round })
            using (LinearGradientBrush fill = new LinearGradientBrush(new Point(30, 22), new Point(98, 108), th.main1, th.main2))
            {
                g.DrawPolygon(op, dome);
                g.FillPolygon(fill, dome);
            }

            // Visor slit
            PointF[] visor = { new PointF(40, 62), new PointF(64, 70), new PointF(88, 62), new PointF(84, 76), new PointF(64, 82), new PointF(44, 76) };
            using (SolidBrush dark = new SolidBrush(Hex("#131724")))
                g.FillPolygon(dark, visor);

            // Trim center ridge & brow
            using (Pen trimP = new Pen(th.trim, 4.5f) { StartCap = LineCap.Round, EndCap = LineCap.Round })
            {
                g.DrawLine(trimP, 64, 26, 64, 96);
                g.DrawLine(trimP, 38, 56, 64, 64);
                g.DrawLine(trimP, 90, 56, 64, 64);
            }
            if (tier >= 4) DrawSparkle(g, 92, 30, 9, Hex("#fffbe0"));
        });
    }

    public static Bitmap RenderChest(int tier)
    {
        var th = ArmorThemes[Math.Min(tier, ArmorThemes.Length - 1)];
        return MakeIcon(g =>
        {
            if (th.glow.A > 0) DrawGlow(g, 64, 64, 54, th.glow);
            Color outCol = Hex("#141826");

            // Flowing cape behind shoulders for tier >= 2
            if (tier >= 2)
            {
                PointF[] cape = { new PointF(28, 34), new PointF(100, 34), new PointF(112, 106), new PointF(16, 106) };
                using (Pen op = new Pen(outCol, 6) { LineJoin = LineJoin.Round })
                using (SolidBrush cb = new SolidBrush(th.cloth))
                {
                    g.DrawPolygon(op, cape);
                    g.FillPolygon(cb, cape);
                }
            }

            // Breastplate torso
            PointF[] torso = {
                new PointF(34, 28), new PointF(50, 24), new PointF(64, 34), new PointF(78, 24), new PointF(94, 28),
                new PointF(108, 48), new PointF(96, 64), new PointF(88, 104), new PointF(64, 112),
                new PointF(40, 104), new PointF(32, 64), new PointF(20, 48)
            };
            using (Pen op = new Pen(outCol, 7) { LineJoin = LineJoin.Round })
            using (LinearGradientBrush fill = new LinearGradientBrush(new Point(24, 24), new Point(104, 112), th.main1, th.main2))
            {
                g.DrawPolygon(op, torso);
                g.FillPolygon(fill, torso);
            }

            // Heraldic cloth tabard stripe + belt
            using (SolidBrush cb = new SolidBrush(th.cloth))
                g.FillRectangle(cb, 54, 48, 20, 58);
            using (Pen op = new Pen(outCol, 4))
            using (SolidBrush tb = new SolidBrush(th.trim))
            {
                g.DrawRectangle(op, 38, 76, 52, 10);
                g.FillRectangle(tb, 38, 76, 52, 10);
                g.DrawEllipse(op, 56, 73, 16, 16);
                g.FillEllipse(tb, 56, 73, 16, 16);
            }

            // Shoulder pauldrons
            using (Pen op = new Pen(outCol, 6))
            using (SolidBrush tb = new SolidBrush(th.trim))
            {
                g.DrawEllipse(op, 18, 28, 28, 28);
                g.DrawEllipse(op, 82, 28, 28, 28);
                g.FillEllipse(tb, 20, 30, 24, 24);
                g.FillEllipse(tb, 84, 30, 24, 24);
            }
            if (tier >= 4) DrawSparkle(g, 96, 26, 9, Hex("#fffbe0"));
        });
    }

    public static Bitmap RenderGloves(int tier)
    {
        var th = ArmorThemes[tier == 4 ? 5 : Math.Min(tier, ArmorThemes.Length - 1)];
        return MakeIcon(g =>
        {
            if (th.glow.A > 0) DrawGlow(g, 64, 64, 50, th.glow);
            Color outCol = Hex("#141826");
            // Armored gauntlet / glove silhouette
            PointF[] gnt = {
                new PointF(40, 22), new PointF(52, 22), new PointF(54, 46),
                new PointF(64, 18), new PointF(76, 18), new PointF(76, 46),
                new PointF(88, 24), new PointF(98, 28), new PointF(92, 68),
                new PointF(98, 104), new PointF(38, 108), new PointF(34, 72),
                new PointF(20, 58), new PointF(28, 46), new PointF(40, 52)
            };
            using (Pen op = new Pen(outCol, 7) { LineJoin = LineJoin.Round })
            using (LinearGradientBrush fill = new LinearGradientBrush(new Point(24, 18), new Point(98, 108), th.main1, th.main2))
            {
                g.DrawPolygon(op, gnt);
                g.FillPolygon(fill, gnt);
            }
            // Cuff trim & knuckle plate
            using (Pen op = new Pen(outCol, 4))
            using (SolidBrush cb = new SolidBrush(th.cloth))
            using (SolidBrush tb = new SolidBrush(th.trim))
            {
                g.DrawRectangle(op, 38, 86, 56, 16);
                g.FillRectangle(cb, 38, 86, 56, 16);
                g.DrawRectangle(op, 42, 48, 48, 12);
                g.FillRectangle(tb, 42, 48, 48, 12);
            }
            if (tier >= 3) DrawSparkle(g, 96, 26, 8, Hex("#fffbe0"));
        });
    }

    public static Bitmap RenderBoots(int tier)
    {
        var th = ArmorThemes[tier == 4 ? 5 : Math.Min(tier, ArmorThemes.Length - 1)];
        return MakeIcon(g =>
        {
            if (th.glow.A > 0) DrawGlow(g, 64, 64, 50, th.glow);
            Color outCol = Hex("#141826");
            PointF[] boot = {
                new PointF(34, 20), new PointF(76, 20), new PointF(74, 70),
                new PointF(108, 84), new PointF(110, 104), new PointF(30, 104),
                new PointF(32, 64)
            };
            using (Pen op = new Pen(outCol, 7) { LineJoin = LineJoin.Round })
            using (LinearGradientBrush fill = new LinearGradientBrush(new Point(30, 20), new Point(108, 104), th.main1, th.main2))
            {
                g.DrawPolygon(op, boot);
                g.FillPolygon(fill, boot);
            }
            // Top cuff + knee guard + sole
            using (Pen op = new Pen(outCol, 4))
            using (SolidBrush cb = new SolidBrush(th.cloth))
            using (SolidBrush tb = new SolidBrush(th.trim))
            {
                g.DrawRectangle(op, 32, 20, 46, 16);
                g.FillRectangle(cb, 32, 20, 46, 16);
                g.DrawRectangle(op, 34, 48, 40, 10);
                g.FillRectangle(tb, 34, 48, 40, 10);
                g.FillRectangle(new SolidBrush(Hex("#222634")), 30, 96, 80, 10);
            }
            if (tier >= 3) DrawSparkle(g, 98, 72, 8, Hex("#fffbe0"));
        });
    }

    public static Bitmap RenderPotion()
    {
        return MakeIcon(g =>
        {
            DrawGlow(g, 64, 72, 48, Color.FromArgb(135, 255, 65, 95));
            Color outCol = Hex("#141826");
            // Cork
            using (Pen op = new Pen(outCol, 6))
            using (SolidBrush cork = new SolidBrush(Hex("#c48b52")))
            {
                g.DrawRectangle(op, 52, 16, 24, 16);
                g.FillRectangle(cork, 52, 16, 24, 16);
            }
            // Glass neck + round bulb
            using (Pen op = new Pen(outCol, 7))
            using (LinearGradientBrush glass = new LinearGradientBrush(new Point(26, 40), new Point(102, 114), Hex("#e4f4ff"), Hex("#7a9ab8")))
            {
                g.DrawRectangle(op, 48, 28, 32, 18);
                g.DrawEllipse(op, 26, 42, 76, 72);
                g.FillRectangle(glass, 48, 28, 32, 18);
                g.FillEllipse(glass, 26, 42, 76, 72);
            }
            // Ruby red healing liquid
            using (LinearGradientBrush liq = new LinearGradientBrush(new Point(32, 60), new Point(96, 110), Hex("#ff5c77"), Hex("#b0122e")))
                g.FillPie(liq, 32, 48, 64, 60, 0, 180);
            using (SolidBrush topSurf = new SolidBrush(Hex("#ff8aa0")))
                g.FillEllipse(topSurf, 34, 70, 60, 14);
            // Glass highlight
            using (Pen shine = new Pen(Color.FromArgb(220, 255, 255, 255), 5) { StartCap = LineCap.Round, EndCap = LineCap.Round })
                g.DrawArc(shine, 34, 50, 60, 56, 195, 58);
            DrawSparkle(g, 88, 44, 8, Hex("#fff5f7"));
        });
    }

    public static void BuildPreview(List<string> paths, string outPath)
    {
        int cols = 8;
        int rows = (paths.Count + cols - 1) / cols;
        int cell = 96;
        using (Bitmap sheet = new Bitmap(cols * cell + 16, rows * cell + 16, PixelFormat.Format32bppArgb))
        using (Graphics g = Graphics.FromImage(sheet))
        {
            g.Clear(Hex("#141926"));
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            using (Font f = new Font("Consolas", 7, FontStyle.Bold))
            using (Brush tb = new SolidBrush(Hex("#f5e6c8")))
            using (Pen bd = new Pen(Hex("#48526e"), 1))
            {
                for (int i = 0; i < paths.Count; i++)
                {
                    int r = i / cols, c = i % cols;
                    int x = 8 + c * cell, y = 8 + r * cell;
                    g.DrawRectangle(bd, x + 2, y + 2, cell - 4, cell - 4);
                    using (Bitmap img = new Bitmap(paths[i]))
                        g.DrawImage(img, x + 16, y + 8, 64, 64);
                    g.DrawString(Path.GetFileNameWithoutExtension(paths[i]), f, tb, x + 4, y + cell - 16);
                }
            }
            Directory.CreateDirectory(Path.GetDirectoryName(outPath));
            sheet.Save(outPath, ImageFormat.Png);
        }
    }
}
"@

$all = New-Object 'System.Collections.Generic.List[string]'

for ($i = 0; $i -lt 7; $i++) {
  $p = Join-Path $OutDir "weapon_paladin_$($i + 1).png"
  [GearIconArtist]::RenderPaladinWeapon($i).Save($p, [System.Drawing.Imaging.ImageFormat]::Png)
  $all.Add($p)
}
for ($i = 0; $i -lt 6; $i++) {
  $p = Join-Path $OutDir "armor_helmet_$($i + 1).png"
  [GearIconArtist]::RenderHelmet($i).Save($p, [System.Drawing.Imaging.ImageFormat]::Png)
  $all.Add($p)
}
for ($i = 0; $i -lt 6; $i++) {
  $p = Join-Path $OutDir "armor_chest_$($i + 1).png"
  [GearIconArtist]::RenderChest($i).Save($p, [System.Drawing.Imaging.ImageFormat]::Png)
  $all.Add($p)
}
for ($i = 0; $i -lt 5; $i++) {
  $p = Join-Path $OutDir "armor_gloves_$($i + 1).png"
  [GearIconArtist]::RenderGloves($i).Save($p, [System.Drawing.Imaging.ImageFormat]::Png)
  $all.Add($p)
}
for ($i = 0; $i -lt 5; $i++) {
  $p = Join-Path $OutDir "armor_boots_$($i + 1).png"
  [GearIconArtist]::RenderBoots($i).Save($p, [System.Drawing.Imaging.ImageFormat]::Png)
  $all.Add($p)
}
$pot = Join-Path $OutDir "pickup_potion.png"
[GearIconArtist]::RenderPotion().Save($pot, [System.Drawing.Imaging.ImageFormat]::Png)
$all.Add($pot)

[GearIconArtist]::BuildPreview($all, $PreviewOut)
Write-Host "Generated $($all.Count) matched 64x64 equipment icons! Preview: $PreviewOut"
