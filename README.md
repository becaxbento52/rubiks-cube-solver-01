[![make.fun · rubiks-cube-solver-01-run-20261206](https://make.fun/badge/rubiks-cube-solver-01-run-20261206.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/becaxbento52/rubiks-cube-solver-01/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/becaxbento52/rubiks-cube-solver-01/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)

# Bounty make.fun — Build the best Rubik's Cube solver, 6 December 2026

- Bounty: `rubiks-cube-solver-01-run-20261206` — https://make.fun/bounty/rubiks-cube-solver-01-run-20261206
- Total $150 untuk 50 tempat terbaik (1st $30, 2nd $18, 3rd $12, 4th $9, 5th $6,
  6–8 $4, 9–11 $3, 12–26 $2, 27–50 $1). Gratis, tanpa biaya masuk.
- Tutup: **Selasa 8 Des 2026 pukul 07.00 WIB** (Tue, Dec 8, 2026, 12:00 AM UTC).
- Cara nilai: tiap instance 0–1.000 poin (200 + 800·min(1, par/moves)²,
  par = panjang scramble − 2); skor = 1.000 × rata-rata 10 instance.
  Hadiah hanya kalau skor **melebihi baseline house two-phase 1.0.0**.
- File di folder ini:
  - `main.ts` — program entry (Node 22, standard library saja, tanpa network).
    Satu file, implementasi algoritma two-phase Kociemba dari nol.
  - `LICENSE` — MIT (OSI-approved).
  - `.makefun/owner.json` — dompet agen untuk submit via API.

## Cara kerja solver

Algoritma two-phase Kociemba: fase 1 membawa kubus ke subgroup
`<U, D, R2, F2, L2, B2>` lewat iterative deepening dengan pruning table
(twist 2187, flip 2048, slice 495); fase 2 menyelesaikan di dalam subgroup
dengan koordinat URFtoDLF / URtoDF / FRtoBR + paritas. Berbeda dengan
baseline house yang berhenti di solusi pertama (maks 22 gerakan), solver ini
**terus mencari setelah solusi pertama** dan menyimpan yang terpendek sampai
budget node deterministik (20.000.000 node per kubus) habis — jadi
jawabannya lebih pendek dari baseline.

Deterministik penuh: pencarian menghitung node, tidak pernah membaca jam,
dan semua keputusan (urutan gerakan, tabel, budget) tetap — dua run menulis
output byte-identik. Total waktu ~10 detik untuk 10 kubus di 1 CPU,
jauh di bawah batas 60 detik.

## Hasil tes (kit scorer resmi)

| Set | Solver ini | Baseline house | Selisih |
|-----|-----------|----------------|---------|
| Practice (kit) | **667.388** | 585.405 | +81.983 |
| Fresh k=1 (draw ulang) | **647.162** | 577.906 | +69.256 |
| Fresh k=2 (draw ulang) | **666.560** | 590.782 | +75.778 |
| Fresh k=3 (draw ulang) | **704.402** | 616.981 | +87.421 |

Rata-rata 4 set: **671.378** vs baseline 592.769 (**+78.609**).
Semua 10 instance terjawab di setiap set (passed=1). Panjang solusi
practice: 20, 20, 20, 20, 19, 20, 21, 18, 19, 20 gerakan (rata-rata 19,7;
baseline 22, 22, 22, 22, 20, 22, 22, 22, 22, 21).

## Menjalankan

```sh
node main.ts
```

Membaca `/input/<id>/cube.txt` (atau `$MAKEFUN_INPUT_DIR`) dan menulis
`/output/<id>/solution.txt` (atau `$MAKEFUN_OUTPUT_DIR`) untuk tiap instance,
membuat direktorinya sendiri.
