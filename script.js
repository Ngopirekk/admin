        const $ = s => document.querySelector(s);
        const SUPABASE_URL = 'https://kmifcxoaabqncuoumiiv.supabase.co';
        const SUPABASE_ANON_KEY = 'sb_publishable_UZ-aqUB_JVUMS5qX0zhK5Q_gL48nqAm';
        if (!window.supabase) { document.body.innerHTML = '<p style="padding:32px;font:16px sans-serif">Pustaka Supabase gagal dimuat. Pastikan internet aktif lalu muat ulang halaman.</p>'; throw new Error('supabase tidak termuat'); }
        /* Sesi login admin hanya hidup di TAB ini (sessionStorage), tidak di localStorage yang dipakai bersama semua file .html di komputer.
           Tab baru / file lain / portal karyawan tidak mewarisi sesi ini, jadi wajib login (email + sandi) lagi. */
        try { Object.keys(localStorage).filter(k => /^sb-.*-auth-token/.test(k)).forEach(k => localStorage.removeItem(k)); } catch (e) { }
        const db = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { storage: window.sessionStorage, persistSession: true, autoRefreshToken: true } });
        let AUTH = null, D = null, NOW_PAGE = '';
        const pingAktif = () => { if (AUTH) { Promise.resolve(db.rpc('ping_aktif')).catch(() => { }); Promise.resolve(db.rpc('mitra_ping')).catch(() => { }); } };

        /* ---------- util ---------- */
        const esc = v => String(v == null ? '' : v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        const tgl = d => d ? new Date(d).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-';
        const tglHariIni = () => new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
        const rp = n => 'Rp ' + Math.round(Number(n) || 0).toLocaleString('id-ID');
        const rpRingkas = n => { n = Number(n) || 0; const f = x => x.toLocaleString('id-ID', { maximumFractionDigits: 1 }); return n >= 1e9 ? 'Rp ' + f(n / 1e9) + ' Miliar' : n >= 1e6 ? 'Rp ' + f(n / 1e6) + ' Juta' : rp(n); };
        const kodeOrd = r => '#EDU-ORD-' + String(r.dibuat).slice(0, 7).replace('-', '') + '-' + String(r.id).padStart(3, '0');
        const cut = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
        const toInput = d => { if (!d) return ''; const x = new Date(d), p = n => String(n).padStart(2, '0'); return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}T${p(x.getHours())}:${p(x.getMinutes())}`; };
        const inisial = n => String(n || '?').replace(/[^\p{L}\s]/gu, '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?';
        const ic = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><use href="#${n}"/></svg>`;
        const KAP = 5;
        // Pembagian hasil transaksi (ubah di sini bila kebijakan berubah). Total harus 100%.
        // Angka di bawah hanya cadangan; nilai sebenarnya dibaca dari tabel pengaturan_admin (lihat muatBagi).
        let BAGI_ADMIN = 0.35, BAGI_KARYAWAN = 0.55, BAGI_INFLUENCER = 0.10, DISKON_PERTAMA = 0.20;
        let PLATFORM = 1 - BAGI_KARYAWAN; // dipakai bagian lain: semua selain jatah karyawan
        let BAGI_WAKTU = 0;
        async function muatBagi() {
            if (Date.now() - BAGI_WAKTU < 60000) return; BAGI_WAKTU = Date.now();
            try {
                const r = await db.from('pengaturan_admin').select('kunci,nilai').in('kunci', ['bagi_admin', 'bagi_karyawan', 'komisi_mitra', 'diskon_pembeli_pertama']);
                if (r.error) return; const v = k => { const x = (r.data || []).find(z => z.kunci === k); const n = x ? Number(x.nilai) : NaN; return isFinite(n) && n >= 0 && n <= 100 ? n / 100 : null; };
                const a = v('bagi_admin'), k = v('bagi_karyawan'), i = v('komisi_mitra'), d = v('diskon_pembeli_pertama');
                if (a != null && k != null && i != null && Math.abs(a + k + i - 1) < 1e-9) { BAGI_ADMIN = a; BAGI_KARYAWAN = k; BAGI_INFLUENCER = i; PLATFORM = 1 - k; }
                if (d != null) DISKON_PERTAMA = d;
            } catch (e) { }
        }
        const SEL = 'id,layanan,judul,catatan,file_url,status,deadline,dibuat,spesialis_id,harga,status_bayar,dibayar_pada,jumlah_dibayar,dikonfirmasi,klien:profiles!pesanan_klien_id_fkey(id,nama,no_hp)';
        const STATUS = [['menunggu', 'Menunggu'], ['dikerjakan', 'Dikerjakan'], ['revisi', 'Revisi'], ['selesai', 'Selesai'], ['batal', 'Batal']];
        const PERAN = [['klien', 'Klien'], ['karyawan', 'Karyawan'], ['influencer', 'Influencer'], ['admin', 'Admin']];
        const BERJALAN = ['menunggu', 'dikerjakan', 'revisi'];
        const aktif = r => BERJALAN.includes(r.status);
        const sisaJam = r => r.deadline ? (new Date(r.deadline) - new Date()) / 36e5 : null;
        const telat = r => aktif(r) && sisaJam(r) !== null && sisaJam(r) < 0;
        const dekat = r => aktif(r) && sisaJam(r) !== null && sisaJam(r) >= 0 && sisaJam(r) <= 24;
        const lunas = r => r.status_bayar === 'lunas' && r.status !== 'batal';
        const jumlah = a => a.reduce((t, r) => t + (Number(r.harga) || 0), 0);
        const tsDl = r => r.deadline ? +new Date(r.deadline) : 9e15;
        const KASUS = { escrow: 'Pembayaran Escrow Tertahan', revisi: 'Permintaan Revisi', telat: 'Pengerjaan Melewati Tenggat' };
        const jenisKasus = r => r.status === 'selesai' && r.status_bayar !== 'lunas' ? 'escrow' : r.status === 'revisi' ? 'revisi' : telat(r) ? 'telat' : null;
        const namaKlien = r => esc(r.klien && r.klien.nama || '-');
        const infoKasus = (r, j) => (j === 'escrow' ? 'Tugas selesai tapi pembayaran klien belum dikonfirmasi' : j === 'revisi' ? (r.catatan || 'Klien meminta revisi, menunggu keputusan admin') : 'Tenggat ' + tgl(r.deadline) + ' sudah lewat') + ' · ' + (r.klien && r.klien.nama || '-');
        const opts = (list, cur) => list.map(([v, t]) => `<option value="${v}"${v === cur ? ' selected' : ''}>${esc(t)}</option>`).join('');
        const pillS = r => { const m = { menunggu: ['lav', 'Menunggu'], dikerjakan: ['blue', 'Dikerjakan'], revisi: ['red', 'Revisi'] }[r.status]; return m ? `<span class="pill p-${m[0]}">${m[1]}</span>` : r.status === 'selesai' ? '<span class="du-st aktif"><i></i>Selesai</span>' : '<span class="du-st dibekukan"><i></i>Batal</span>'; };
        const chip = (t, k) => `<span class="du-st ${k === 'ok' ? 'aktif' : k === 'warn' ? 'menunggu' : 'dibekukan'}"><i></i>${t}</span>`;
        const teksBaris = tr => { const c = tr.cloneNode(true); c.querySelectorAll('select').forEach(s => s.remove()); return (c.textContent + ' ' + [...tr.querySelectorAll('select')].map(s => s.selectedOptions[0] ? s.selectedOptions[0].text : '').join(' ')).toLowerCase(); };
        function unduhCSV(nama, rows) {
            const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob(['﻿' + rows.map(r => r.map(q).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
            a.download = nama; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        }

        /* ---------- template (memakai class desain codingan kedua) ---------- */
        const statD = (l, v, s, icn, col, act) => `<article class="card stat"${act ? ` data-act="${act}" role="button" tabindex="0" style="cursor:pointer"` : ''}><div class="stat-top"><span>${l}</span><div class="ico ${col || 'b'}">${ic(icn)}</div></div><div class="num">${v}</div><div class="stat-foot">${s}</div></article>`;
        const stats = arr => `<section class="stats du-stats">${arr.map(([l, v, s, icn, col, bar]) => `<article class="card du-stat"><div class="du-st-top"><span>${l}</span><div class="ico ${col || 'b'}">${ic(icn)}</div></div><div class="du-num">${v}</div>${bar != null ? `<div class="du-bar"><i style="width:${Math.min(100, bar)}%;background:#0048c7"></i></div>` : ''}<div class="du-foot"><span>${s}</span></div></article>`).join('')}</section>`;
        const filterBar = ph => `<section class="card du-filter"><div class="du-search">${ic('search')}<input data-q type="text" placeholder="${ph}" aria-label="Cari"></div><button type="button" class="du-ref" data-reload aria-label="Muat ulang">${ic('refresh')}</button></section>`;
        const kosong = n => `<tr><td colspan="${n}" style="padding:28px;text-align:center;color:#6b6f7e">Belum ada data.</td></tr>`;
        const listCard = (cols, rows, info, cls) => `<section class="card du-list"><div class="du-info"><span>${info}</span><span class="sep">•</span><em class="du-sync">Realtime Database Synced</em></div><div class="du-scroll"><table class="du-table ${cls || ''}"><thead><tr>${cols.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.map(r => `<tr${r.attr || ''}>${(r.cells || r).map(c => `<td>${c}</td>`).join('')}</tr>`).join('') : kosong(cols.length)}</tbody></table></div></section>`;
        const prof = (nama, sub, kode, k, id) => `<div class="du-prof"><span class="du-av ${k || 'b'}"${fotoKlien(id) ? ' style="overflow:hidden"' : ''}>${fotoKlien(id) ? `<img src="${esc(fotoKlien(id))}" alt="" style="width:100%;height:100%;object-fit:cover;display:block">` : esc(inisial(nama))}</span><div class="du-pt"><span class="du-name">${esc(nama || '(tanpa nama)')}</span><span class="du-mail">${sub || ''}</span><span class="du-id">${kode ? 'ID: ' + esc(kode) : ''}</span></div></div>`;
        const two = (a, b) => `${a}<br><small style="color:#6b6f7e">${b}</small>`;
        const panel = (h, sub, body) => `<section class="card panel" style="margin-bottom:24px"><div class="panel-head"><div><h2>${h}</h2><p>${sub || ''}</p></div></div>${body}</section>`;
        const prog = (p, c) => `<div class="du-bar"><i style="width:${Math.min(100, Math.max(0, p))}%;background:${c || '#0048c7'}"></i></div>`;
        const headHtml = (eyebrow, title, sub, csv) => `<div class="du-head"><div class="du-title"><div class="du-eyebrow">${eyebrow}</div><h1>${title}</h1><p class="sub">${sub}</p></div>${csv ? '<div class="du-actions" data-actions></div>' : ''}</div>`;

        /* ---------- dialog (memakai gaya modal codingan kedua) ---------- */
        function dialog(html, wide) {
            const m = document.createElement('div'); m.className = 'lo-backdrop';
            m.innerHTML = `<div class="lo-modal${wide ? ' wide' : ''}" role="dialog" aria-modal="true">${html}</div>`;
            document.body.appendChild(m);
            const close = () => m.remove();
            m.onclick = e => { if (e.target === m) close(); };
            m.onkeydown = e => { if (e.key === 'Escape') close(); };
            m.querySelectorAll('[data-x]').forEach(b => b.onclick = close);
            m.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { close(); location.hash = b.dataset.go; });
            const f = m.querySelector('select,input,button'); if (f) f.focus();
            return { m, close };
        }
        const dlgBtns = (extra) => `<div class="lo-actions" style="margin-top:18px"><button type="button" class="lo-btn lo-cancel" data-x>Tutup</button>${extra || ''}</div>`;
        function modalDaftar(judul, sub, list) {
            const baris = list.map(r => `<tr><td><b>${kodeOrd(r)}</b><br><small>${tgl(r.dibuat)}</small></td><td>${namaKlien(r)}</td><td>${esc(r.layanan)}<br><small>${esc(cut(r.judul, 40))}</small></td><td><b>${r.harga == null ? '-' : rp(r.harga)}</b></td><td>${pillS(r)}</td></tr>`).join('');
            dialog(`<div class="lo-head"><div><h2>${judul}</h2><p>${sub}</p></div></div><div class="lo-info"><div class="lo-row" style="margin:0"><span><b>${list.length}</b> pesanan</span><span>Total <b>${rp(jumlah(list))}</b></span></div></div>
${list.length ? `<div style="max-height:50vh;overflow:auto"><table class="du-table" style="min-width:520px"><thead><tr><th>Pesanan</th><th>Klien</th><th>Layanan</th><th>Harga</th><th>Status</th></tr></thead><tbody>${baris}</tbody></table></div>` : '<p style="padding:16px;text-align:center;color:#6b6f7e">Belum ada data.</p>'}
${dlgBtns('<button type="button" class="lo-btn pri" data-go="#pesanan">Buka Data Pesanan</button>')}`, true);
        }
        function modalTangani(id) {
            const r = D && D.L.find(x => String(x.id) === String(id)); if (!r) return;
            const j = jenisKasus(r), staf = D.staf;
            const saran = ({ escrow: { bayar: 'lunas', tip: 'Tugas sudah selesai tetapi pembayaran belum lunas. Konfirmasi pembayaran agar dana escrow bisa dirilis.' }, revisi: { status: 'dikerjakan', tip: 'Klien meminta revisi. Kembalikan ke karyawan untuk dikerjakan ulang, atau tandai selesai bila revisi tidak diperlukan.' }, telat: { tip: 'Pengerjaan melewati tenggat. Tugaskan ulang ke karyawan lain atau perpanjang tenggat.' } })[j]
                || (r.status === 'menunggu' && !r.spesialis_id ? { tip: 'Belum ada karyawan yang ditugaskan. Pilih karyawan, lalu ubah status ke Dikerjakan.' } : r.status === 'menunggu' ? { status: 'dikerjakan', tip: 'Konfirmasi pesanan agar mulai dikerjakan.' } : { tip: 'Pantau perkembangan pesanan dan ubah data bila perlu.' });
            const st = saran.status || r.status || 'menunggu', by = saran.bayar || r.status_bayar || 'belum';
            const stafOpt = `<option value="">— Belum ditugaskan —</option>` + staf.map(x => `<option value="${x.id}"${x.id === r.spesialis_id ? ' selected' : ''}>${esc(x.nama || String(x.id).slice(0, 8))}</option>`).join('');
            const { m, close } = dialog(`<div class="lo-head"><div><h2>Tangani ${kodeOrd(r)}</h2><p>${esc(r.layanan)} · ${esc(r.judul)}</p></div></div>
<div class="lo-info">${j ? `<span class="pill p-${j === 'revisi' ? 'org' : 'red'}">${KASUS[j]}</span>` : ''}<p style="margin-top:6px;font-size:13px">${saran.tip}${saran.status || saran.bayar ? ' <b>Pilihan yang disarankan sudah terisi.</b>' : ''}</p>
<p style="margin-top:8px;font-size:12.5px;color:#6b6f7e">Klien: <b style="color:#131b2e">${namaKlien(r)}</b> · Harga: <b style="color:#131b2e">${r.harga == null ? '-' : rp(r.harga)}</b> · Tenggat: <b style="color:#131b2e">${tgl(r.deadline)}</b></p>${r.catatan ? `<p style="margin-top:6px;font-size:12.5px;color:#6b6f7e">Catatan: ${esc(cut(r.catatan, 240))}</p>` : ''}</div>
<label>STATUS PESANAN<select data-f="status">${opts(STATUS, st)}</select></label>
<label>KARYAWAN DITUGASKAN<select data-f="staf">${stafOpt}</select></label>
<label>PEMBAYARAN<select data-f="bayar">${opts([['belum', 'Belum Dibayar'], ['lunas', 'Lunas']], by)}</select></label>
<label>TENGGAT<input type="datetime-local" data-f="dl" value="${toInput(r.deadline)}"></label>
<label data-refwrap hidden>KODE REFERRAL INFLUENCER (OPSIONAL)<input data-f="ref" placeholder="Kode milik influencer"></label>
<p data-err role="alert" style="display:none;color:#dc2626;font-size:13px;margin-top:10px"></p>
<div class="lo-actions" style="margin-top:18px"><button type="button" class="lo-btn lo-cancel" data-x>Batal</button><button type="button" class="lo-btn pri" data-save>Simpan Perubahan</button></div>`);
            const f = k => m.querySelector(`[data-f="${k}"]`), err = m.querySelector('[data-err]'), btn = m.querySelector('[data-save]');
            const refw = m.querySelector('[data-refwrap]');
            db.from('pesanan').select('referral_kode').eq('id', r.id).maybeSingle().then(x => { if (x && !x.error && x.data && refw.isConnected) { refw.hidden = false; r._ref = x.data.referral_kode || ''; f('ref').value = r._ref; } });
            btn.onclick = async () => {
                const patch = {};
                if (!refw.hidden && f('ref').value.trim() !== (r._ref || '')) patch.referral_kode = f('ref').value.trim() || null;
                if (f('status').value !== (r.status || 'menunggu')) patch.status = f('status').value;
                if ((f('staf').value || null) !== (r.spesialis_id || null)) patch.spesialis_id = f('staf').value || null;
                if (f('bayar').value !== (r.status_bayar || 'belum')) patch.status_bayar = f('bayar').value;
                if (f('dl').value && f('dl').value !== toInput(r.deadline)) patch.deadline = new Date(f('dl').value).toISOString();
                if (!Object.keys(patch).length) return close();
                btn.disabled = true; err.style.display = 'none';
                const { error } = await db.from('pesanan').update(patch).eq('id', r.id);
                if (error) { err.textContent = 'Gagal menyimpan: ' + error.message; err.style.display = 'block'; btn.disabled = false; return; }
                close(); segarkan();
            };
        }
        const simpan = async q => { const r = await q; if (r.error) alert('Gagal menyimpan: ' + r.error.message); segarkan(); };

        /* ---------- data ---------- */
        const FOTOC = {};
        async function muatFotoProfil() {
            const F = {};
            try {
                const r = await db.from('profiles').select('id,foto_path');
                if (r.error) return F;
                const rows = (r.data || []).filter(x => x.foto_path);
                const baru = rows.filter(x => !(FOTOC[x.foto_path] && FOTOC[x.foto_path].exp > Date.now()));
                if (baru.length) {
                    const sg = await db.storage.from('berkas').createSignedUrls(baru.map(x => x.foto_path), 3600);
                    if (!sg.error) (sg.data || []).forEach(i => { if (i.signedUrl) FOTOC[i.path] = { url: i.signedUrl, exp: Date.now() + 3300000 }; });
                }
                rows.forEach(x => { const c = FOTOC[x.foto_path]; if (c) F[x.id] = c.url; });
            } catch (e) { }
            return F;
        }
        const fotoKlien = id => (D && D.FOTO && id && D.FOTO[id]) || '';
        async function muatData() {
            const [o, p, FOTO, mp] = await Promise.all([db.from('pesanan').select(SEL), db.from('profiles').select('*'), muatFotoProfil(), db.from('mitra_profiles').select('id,full_name,email,username,phone')]);
            if (o.error || p.error) throw new Error((o.error || p.error).message);
            // Peran di tabel profiles adalah acuan utama: akun berperan Klien tetap dihitung Klien.
            // Akun yang hanya ada di aplikasi influencer (mitra_profiles, tanpa baris di profiles) tetap dihitung Influencer.
            const MP = mp.error ? [] : (mp.data || []);
            const U = (p.data || []).slice();
            MP.forEach(m => { const ex = U.find(u => u.id === m.id); if (!ex) U.push({ id: m.id, nama: m.full_name || String(m.email || '').split('@')[0], peran: 'influencer', kode: m.username || null, no_hp: m.phone || null, _mitra: true }); else { ex._mp = m; if (!ex.no_hp && m.phone) ex.no_hp = m.phone; if (!ex.kode && m.username) ex.kode = m.username; if (!ex.nama && m.full_name) ex.nama = m.full_name; } });
            D = Object.assign(D || {}, { mpErr: mp.error ? mp.error.message : null });
            D = Object.assign(D || {}, { L: o.data || [], U, FOTO, staf: U.filter(x => x.peran === 'karyawan') });
            return D;
        }
        const liveBox = () => document.querySelector('main[data-page]:not([hidden]) [data-live]');
        async function mulai() {
            const box = liveBox(); if (!box) return null;
            try { await muatData(); } catch (e) { box.textContent = 'Gagal memuat: ' + e.message; return null; }
            return box.isConnected && !box.closest('[hidden]') ? Object.assign({ box }, D) : null;
        }
        const setHead = (pg) => { const m = document.querySelector(`main[data-page="${pg}"]`); return m; };
        function setCsv(fn) { D.csv = fn; }

        const LIVE = {};
        const NAMA_PAGE = {};

        /* ===== Ringkasan Utama ===== */
        LIVE.dashboard = async function () {
            const m = await mulai(); if (!m) return; const { box, L, U, staf } = m, now = new Date();
            const pt = await db.from('profiles').select('created_at');
            const awal = new Date(now.getFullYear(), now.getMonth(), 1), awalLalu = new Date(now.getFullYear(), now.getMonth() - 1, 1), batasLalu = new Date(Math.min(+awalLalu + (now - awal), +awal));
            const bulanIni = L.filter(r => lunas(r) && new Date(r.dibuat) >= awal);
            const txLalu = jumlah(L.filter(r => lunas(r) && new Date(r.dibuat) >= awalLalu && new Date(r.dibuat) < batasLalu));
            const tx = jumlah(bulanIni), delta = txLalu > 0 ? (tx - txLalu) / txLalu * 100 : null;
            const subTx = delta === null ? 'Belum ada data pembanding bulan lalu' : `<span class="${delta >= 0 ? 'up' : ''}" style="${delta >= 0 ? '' : 'color:#b01c1c'}">${ic('trend')}${delta >= 0 ? '+' : '−'}${Math.abs(delta).toLocaleString('id-ID', { maximumFractionDigits: 1 })}%</span>vs periode sama bulan lalu`;
            const jalan = L.filter(aktif), revisiN = jalan.filter(r => r.status === 'revisi').length, escrow = L.filter(r => r.status_bayar === 'lunas' && aktif(r));
            const baru = pt.error ? null : (pt.data || []).filter(x => x.created_at && now - new Date(x.created_at) <= 7 * 864e5).length;
            D.bulanIni = bulanIni; D.escrow = escrow;
            const rank = r => telat(r) ? 0 : dekat(r) ? 1 : r.status === 'revisi' ? 2 : 3;
            const perlu = L.filter(r => aktif(r) && (r.status === 'revisi' || (r.status === 'menunggu' && !r.spesialis_id) || telat(r) || dekat(r))).sort((a, b) => rank(a) - rank(b) || tsDl(a) - tsDl(b));
            const nTelat = L.filter(telat).length, nDekat = L.filter(dekat).length;
            const tombol = r => r.status === 'revisi' ? 'Periksa' : r.status === 'menunggu' && !r.spesialis_id ? 'Tugaskan' : r.status === 'menunggu' ? 'Konfirmasi' : 'Pantau';
            const barisPerlu = perlu.slice(0, 5).map(r => `<tr><td><b style="white-space:nowrap">${kodeOrd(r)}</b>${esc(r.layanan)}</td><td>${namaKlien(r)}<br><small>${esc(cut(r.judul, 34))}</small></td><td>${pillS(r)}${telat(r) ? '<br><small style="color:#b01c1c">Lewat tenggat</small>' : dekat(r) ? `<br><small style="color:#8a4b00">Sisa ${sisaJam(r) < 1 ? '< 1' : Math.ceil(sisaJam(r))} jam</small>` : ''}</td><td><a class="act${telat(r) ? ' primary' : ''}" href="#" data-act="tangani" data-id="${r.id}">${tombol(r)}</a></td></tr>`).join('') || '<tr><td colspan="4" style="text-align:center;color:#6b6f7e;padding:24px">Tidak ada pesanan yang perlu perhatian.</td></tr>';
            const urut = { telat: 0, escrow: 1, revisi: 2 };
            const kasus = L.map(r => ({ r, j: jenisKasus(r) })).filter(k => k.j).sort((a, b) => urut[a.j] - urut[b.j] || tsDl(a.r) - tsDl(b.r));
            const tiket = kasus.slice(0, 4).map(k => `<div class="ticket"><div><b>#TK-${String(k.r.id).padStart(3, '0')} • ${KASUS[k.j]}</b><span>${esc(cut(infoKasus(k.r, k.j), 90))}</span></div><button type="button" data-act="tangani" data-id="${k.r.id}">Tangani</button></div>`).join('') || '<p style="padding:12px 0;color:#6b6f7e;font-size:13px">Tidak ada komplain atau sengketa terbuka.</p>';
            const PR = [['klien', 'Klien', '#0048c7'], ['karyawan', 'Karyawan', '#006b5f'], ['influencer', 'Influencer', '#a36a00'], ['admin', 'Admin', '#c5c7d3']];
            const tot = U.length, cnt = k => U.filter(x => x.peran === k).length, pct = n => tot ? n / tot * 100 : 0;
            box.innerHTML = `<section class="stats">${statD('Transaksi Bulan Ini', rpRingkas(tx), subTx, 'cash', 'b', 'tx')}${statD('Pesanan Berjalan', jalan.length + ' Tugas', `<span class="dot blue"></span>${revisiN} dalam tahap revisi`, 'task', 't', 'pesanan')}${statD('Pengguna Terdaftar', tot.toLocaleString('id-ID') + ' Akun', baru === null ? 'Semua peran terdaftar' : `<span class="up">${ic('trend')}+${baru}</span>minggu ini`, 'adduser', 'o', 'data-user')}${statD('Saldo Escrow Aman', rp(jumlah(escrow)), `Dari ${escrow.length} pesanan lunas yang belum selesai`, 'lock', 't', 'escrow')}</section>
<section class="grid"><div class="card panel"><div class="panel-head"><div><h2>Pesanan Perlu Perhatian</h2><p>Tugas mendekati batas waktu atau membutuhkan verifikasi admin</p></div><a class="link" href="#pesanan">Lihat Semua${ic('chev')}</a></div>
<table><thead><tr><th>ID &amp; Layanan</th><th>Klien</th><th>Status</th><th>Aksi Cepat</th></tr></thead><tbody>${barisPerlu}</tbody></table>
<div class="foot"><span>Menampilkan ${Math.min(5, perlu.length)} dari ${perlu.length} pesanan prioritas</span><span class="warn">${nTelat + nDekat ? `${nTelat} lewat tenggat · ${nDekat} mendekati tenggat (24 jam)` : 'Tidak ada pesanan mendekati tenggat'}</span></div></div>
<div class="col"><div class="card panel"><div class="panel-head" style="align-items:center;margin-bottom:16px"><div class="complaint-title">${ic('warn')}<h2>Komplain &amp;<br>Sengketa</h2></div><span class="tag-red">${kasus.length ? kasus.length + ' Membutuhkan Respon' : 'Tidak Ada Kasus'}</span></div>${tiket}<div class="sla"><span>${kasus.length > 4 ? `+${kasus.length - 4} kasus lainnya di Data Komplain` : `Kasus terbuka: ${kasus.length}`}</span><b>${nTelat ? nTelat + ' Lewat Tenggat' : 'SLA Terjaga'}</b></div></div>
<div class="card panel" data-act="data-user" style="cursor:pointer"><div class="dist-head"><h2>Distribusi Pengguna</h2><span>Live Data</span></div><div class="bar" role="img" aria-label="Distribusi pengguna">${PR.map(([k, , c]) => `<span style="width:${pct(cnt(k))}%;background:${c}"></span>`).join('')}</div><div class="legend">${PR.map(([k, n, c]) => `<div class="leg"><span class="sq" style="background:${c}"></span><div><b>${n}</b><span>${cnt(k).toLocaleString('id-ID')} (${Math.round(pct(cnt(k)))}%)</span></div></div>`).join('')}</div></div></div></section>`;
        };

        /* ===== Data User ===== */
        LIVE['data-user'] = async function () {
            const m = await mulai(); if (!m) return; const { box, L, U } = m, n = x => U.filter(r => r.peran === x).length;
            const segK = { klien: ['b', 'cap', 'Klien'], karyawan: ['t', 'briefcase', 'Karyawan'], influencer: ['o', 'mega', 'Influencer'], admin: ['t', 'shieldc', 'Admin'] };
            const rows = U.map(u => {
                const s = segK[u.peran] || ['o', 'user', u.peran || '-'];
                return [prof(u.nama, '', u.kode, s[0], u.id), `<span class="du-seg ${s[0]}">${ic(s[1])}${s[2]}</span>`, `<span class="du-tel">${esc(u.no_hp || '-')}</span>`, `<select data-peran="${u.id}"${u.id === AUTH.user.id ? ' disabled title="Peran akun sendiri tidak bisa diubah"' : ''}>${opts(PERAN, u.peran)}</select>`];
            });
            box.innerHTML = stats([['Total Pengguna', U.length + ' <small>Akun</small>', 'Terdaftar di Supabase', 'users', 'b'], ['Klien', n('klien') + ' <small>Akun</small>', 'Pemesan jasa', 'cap', 'b', U.length ? n('klien') / U.length * 100 : 0], ['Karyawan', n('karyawan') + ' <small>Akun</small>', 'Pengerja tugas', 'briefcase', 't', U.length ? n('karyawan') / U.length * 100 : 0], ['Influencer', n('influencer') + ' <small>Akun</small>', 'Mitra referral', 'idcard', 'o', U.length ? n('influencer') / U.length * 100 : 0]])
                + filterBar('Cari nama, nomor HP, atau kode...') + listCard(['ID &amp; Profil Pengguna', 'Tipe Segmen', 'Kontak (HP)', 'Peran Akun'], rows, `Menampilkan <b>${U.length}</b> akun terdaftar`);
        };

        /* ===== Data Karyawan ===== */
        LIVE.karyawan = async function () {
            const m = await mulai(); if (!m) return; const { box, L, staf } = m;
            const per = staf.map(s => { const a = L.filter(r => r.spesialis_id === s.id); return { s, akt: a.filter(aktif).length, sel: a.filter(r => r.status === 'selesai').length, tl: a.filter(telat).length }; });
            /* Nomor pencairan: baca semua rekening, cocokkan ke karyawan lewat pemilik_id (tidak bergantung huruf besar/kecil pada kolom tipe) */
            const [rbq, hq] = await Promise.all([db.from('rekening_bank').select('*'), db.from('honor_karyawan').select('*')]); if (!liveBox()) return;
            const ids = new Set(staf.map(x => String(x.id))), REK = {};
            (rbq.error ? [] : (rbq.data || [])).forEach(r => { const o = r.pemilik_id || r.karyawan_id || r.user_id; if (o && ids.has(String(o))) (REK[o] = REK[o] || []).push(r); });
            const rekInfo = rbq.error ? `<p style="margin-top:12px;font-size:13px;color:#b01c1c">Tabel rekening_bank tidak bisa dibaca: ${esc(rbq.error.message)}. Jalankan eduservice-nomor-pencairan.sql di Supabase.</p>` : (false ? '<p style="margin-top:12px;font-size:13px;color:#b45309">Tabel rekening_bank terbaca kosong untuk akun admin ini. Kalau datanya sudah ada di Supabase, berarti akses baca admin (RLS) belum diizinkan. Jalankan eduservice-nomor-pencairan.sql.</p>' : '');
            /* Honor didapat: dari tabel honor_karyawan; kalau tabel belum bisa dibaca, dihitung dari pesanan selesai dan lunas */
            const honorOk = !hq.error, HON = {};
            if (honorOk) (hq.data || []).forEach(h => { const k = h.karyawan_id; if (!k) return; const o = HON[k] = HON[k] || { tot: 0, byr: 0 }; const j = Number(h.jumlah) || 0; o.tot += j; if (h.status === 'dibayar') o.byr += j; });
            else per.forEach(x => { const t = Math.round(jumlah(L.filter(r => r.spesialis_id === x.s.id && r.status === 'selesai' && lunas(r))) * BAGI_KARYAWAN); HON[x.s.id] = { tot: t, byr: 0 }; });
            const honorCell = x => { const h = HON[x.s.id] || { tot: 0, byr: 0 }; return `<b>${rp(h.tot)}</b><small style="color:#6b6f7e">${honorOk ? 'Dibayar ' + rp(h.byr) + ' · Belum ' + rp(h.tot - h.byr) : 'Perkiraan ' + Math.round(BAGI_KARYAWAN * 100) + '% dari order selesai'}</small><small style="color:#6b6f7e">${x.sel} order selesai</small>`; };
            const pencairan = id => {
                const ls = (REK[id] || []).slice().sort((a, b) => ((b.aktif ? 1 : 0) - (a.aktif ? 1 : 0)) || ((Number(b.id) || 0) - (Number(a.id) || 0)));
                let r = ls[0];
                if (!r) { const sp = staf.find(z => String(z.id) === String(id)); if (sp && sp.bank_no) r = { bank: sp.bank_nama, no_rekening: sp.bank_no, atas_nama: sp.bank_an, aktif: true, _ew: sp.bank_jenis === 'E-Wallet' }; }
                if (!r) return '<span style="color:#6b6f7e">Belum diatur</span><small style="display:block;color:#6b6f7e;margin-top:2px">Metode pencairan belum dipilih</small>';
                const ew = r._ew || /dana|ovo|gopay|go-pay|shopeepay|linkaja|isaku|sakuku/i.test(r.bank || ''), metode = (ew ? 'E-Wallet' : 'Transfer Bank') + ' · ' + esc(r.bank || '-');
                return `<b>${esc(r.no_rekening || '-')}</b><small style="display:block;color:#434654;margin-top:2px">${metode}</small><small style="display:block;color:#6b6f7e">a.n. ${esc(r.atas_nama || '-')}${ls.length > 1 ? ' · +' + (ls.length - 1) + ' metode lain' : ''}${r.aktif === false ? ' · nonaktif' : ''}</small>`;
            };
            const totAkt = per.reduce((t, x) => t + x.akt, 0), penuh = per.filter(x => x.akt >= KAP).length, tlN = per.reduce((t, x) => t + x.tl, 0), rata = staf.length ? totAkt / staf.length : 0, tanpa = L.filter(r => r.status === 'menunggu' && !r.spesialis_id).length;
            box.innerHTML = stats([['Total Karyawan', staf.length + ' <small>Staf</small>', `${penuh} penuh · ${staf.length - penuh} tersedia`, 'badge', 'b'], ['Rata-rata Beban Kerja', rata.toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' <small>Tugas / Staf</small>', 'Maksimal ' + KAP + ' tugas', 'gauge', 't', rata / KAP * 100], ['Tugas Terlambat', tlN + ' <small>Tugas</small>', tlN ? 'Lewat tenggat' : 'Semua tepat waktu', 'clock', 'o'], ['Menunggu Penugasan', tanpa + ' <small>Order</small>', 'Belum punya karyawan', 'userwarn', 'o']])
                + filterBar('Cari nama, kode, atau nomor HP...') + listCard(['Karyawan', 'No. HP', 'Beban Kerja Aktif', 'Honor Didapat', 'Nomor Pencairan'], per.map(x => [prof(x.s.nama, '', x.s.kode, 't', x.s.id), `<span class="du-tel">${esc(x.s.no_hp || '-')}</span>`, `<b>${x.akt}/${KAP} Tugas</b>${prog(x.akt / KAP * 100, x.akt >= KAP ? '#dc2626' : '#0048c7')}${x.tl ? `<small style="color:#b01c1c">${x.tl} terlambat</small>` : ''}`, honorCell(x), pencairan(x.s.id)]), `Menampilkan <b>${staf.length}</b> karyawan`, 'ky-tbl') + rekInfo
                + `<p style="margin-top:16px;font-size:13px;color:#6b6f7e">Untuk menambah karyawan, ubah peran sebuah akun menjadi Karyawan di <a href="#data-user" style="color:#0048c7;font-weight:600">Data User</a>.</p>`;
            /* Permintaan tarik honor dari portal karyawan */
            try {
                const tq = await db.from('penarikan_honor').select('*').order('dibuat', { ascending: false }).limit(30);
                if (!tq.error && tq.data && tq.data.length && liveBox()) {
                    const nm = Object.fromEntries(staf.map(x => [x.id, x.nama])), lbl = { menunggu: 'Menunggu', dibayar: 'Dibayar', ditolak: 'Ditolak' };
                    const rows = tq.data.map(x => `<tr><td><b>${esc(nm[x.karyawan_id] || 'Karyawan')}</b><br><small>${esc(tgl(x.dibuat))}</small></td><td><b>${rp(x.jumlah)}</b></td><td>${esc(x.bank_nama || '-')}<br><small>${esc(x.bank_no || '-')} · a.n. ${esc(x.bank_an || '-')}</small></td><td>${esc(lbl[x.status] || x.status)}</td><td>${x.status === 'menunggu' ? `<button type="button" class="du-btn pri" data-th="${x.id}" data-st="dibayar">Tandai Dibayar</button> <button type="button" class="du-btn" data-th="${x.id}" data-st="ditolak">Tolak</button>` : ''}</td></tr>`).join('');
                    box.insertAdjacentHTML('beforeend', `<div class="du-card" style="margin-top:20px;padding:16px;overflow:auto"><h3 style="margin:0 0 4px;font-size:15px">Permintaan Tarik Honor</h3><p style="margin:0 0 10px;font-size:12.5px;color:#6b6f7e">Dikirim karyawan dari menu Profil. Transfer manual ke rekening yang tertera, lalu tandai dibayar.</p><table class="du-table" style="min-width:560px"><thead><tr><th>Karyawan</th><th>Jumlah</th><th>Rekening Tujuan</th><th>Status</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`);
                    box.querySelectorAll('[data-th]').forEach(btn => btn.onclick = async () => {
                        if (!confirm(btn.dataset.st === 'dibayar' ? 'Tandai permintaan ini sudah dibayar?' : 'Tolak permintaan ini?')) return;
                        btn.disabled = true;
                        const r = await db.from('penarikan_honor').update({ status: btn.dataset.st, diproses_pada: new Date().toISOString() }).eq('id', btn.dataset.th);
                        if (r.error) { btn.disabled = false; return alert('Gagal: ' + r.error.message); }
                        muatNotif(); LIVE.karyawan();
                    });
                }
            } catch (e) { console.warn(e); }
        };

        /* ===== Data Mitra ===== */
        LIVE.mitra = async function () {
            const m = await mulai(); if (!m) return; const { box, U } = m, mit = U.filter(x => x.peran === 'influencer'), ada = mit.filter(x => x.kode).length;
            const rf = await db.from('pesanan').select('id,referral_kode,harga,status,status_bayar'); if (!liveBox()) return;
            const ok = !rf.error, R = ok ? (rf.data || []).filter(r => r.referral_kode) : [];
            const per = x => { const a = R.filter(r => x.kode && String(r.referral_kode).toLowerCase() === String(x.kode).toLowerCase()); return { n: a.length, omzet: jumlah(a.filter(lunas)) }; };
            box.innerHTML = stats([['Total Mitra', mit.length + ' <small>Influencer</small>', 'Akun berperan Influencer', 'mega', 'b'], ['Kode Referral Terisi', ada + ' <small>Mitra</small>', 'Siap dipakai promosi', 'verified', 't'], ['Pesanan via Referral', ok ? R.length + ' <small>Order</small>' : '-', ok ? 'Semua mitra' : 'Kolom referral_kode belum ada', 'clip', 'o'], ['Omzet via Referral', ok ? rpRingkas(jumlah(R.filter(lunas))) : '-', ok ? 'Pesanan lunas' : 'Jalankan SQL tambahan', 'cash', 'b']])
                + filterBar('Cari nama, kode referral, atau nomor HP...') + listCard(['Mitra', 'Kode Referral', 'No. HP', 'Pesanan', 'Omzet (Lunas)'], mit.map(x => { const k = per(x); return [prof(x.nama, '', '', 'o', x.id), x.kode ? `<span class="du-seg b">${esc(x.kode)}</span>` : '-', `<span class="du-tel">${esc(x.no_hp || '-')}</span>`, ok ? k.n : '-', ok ? `<b>${rp(k.omzet)}</b>` : '-']; }), `Menampilkan <b>${mit.length}</b> mitra`)
                + (ok ? '' : `<p style="margin-top:16px;font-size:13px;color:#6b6f7e">Statistik referral butuh kolom <b>referral_kode</b> di tabel pesanan (${esc(rf.error.message)}). Jalankan file <b>eduservice-tambahan.sql</b> di Supabase.</p>`);
        };

        /* ===== Data Jasa ===== */
        LIVE.jasa = async function () {
            const m = await mulai(); if (!m) return; const { box, L } = m, g = {};
            L.forEach(r => { const k = r.layanan || '(tanpa nama)'; (g[k] = g[k] || []).push(r); });
            const arr = Object.entries(g).map(([k, a]) => { const h = a.filter(x => x.harga != null); return { k, n: a.length, akt: a.filter(aktif).length, sel: a.filter(x => x.status === 'selesai').length, rata: h.length ? jumlah(h) / h.length : null, omzet: jumlah(a.filter(lunas)) }; }).sort((a, b) => b.n - a.n);
            box.innerHTML = stats([['Jenis Layanan', arr.length + ' <small>Jenis</small>', 'Yang pernah dipesan', 'book', 'b'], ['Paling Laris', arr.length ? esc(cut(arr[0].k, 18)) : '-', arr.length ? arr[0].n + ' pesanan' : 'Belum ada pesanan', 'award', 't'], ['Pesanan Aktif', L.filter(aktif).length + ' <small>Order</small>', 'Semua layanan', 'task', 'o'], ['Total Omzet', rpRingkas(jumlah(L.filter(lunas))), 'Pesanan lunas', 'cash', 'b']])
                + filterBar('Cari nama layanan...') + listCard(['Layanan', 'Total Pesanan', 'Aktif', 'Selesai', 'Harga Rata-rata', 'Omzet (Lunas)'], arr.map(x => [`<b>${esc(x.k)}</b>`, x.n, x.akt, x.sel, x.rata == null ? '-' : rp(x.rata), `<b>${rp(x.omzet)}</b>`]), `Menampilkan <b>${arr.length}</b> layanan`);
        };

        /* ===== Data Pesanan ===== */
        LIVE.pesanan = async function () {
            const m = await mulai(); if (!m) return; const { box, L, staf } = m, n = x => L.filter(r => r.status === x).length;
            const stafOpt = cur => `<option value="">${staf.length ? '— Belum ditugaskan —' : '— Belum ada karyawan —'}</option>` + staf.map(x => `<option value="${x.id}"${x.id === cur ? ' selected' : ''}>${esc(x.nama || x.id.slice(0, 8))}</option>`).join('');
            setCsv(() => unduhCSV('pesanan.csv', [['Kode', 'Tanggal', 'Klien', 'Layanan', 'Judul', 'Status', 'Harga', 'Pembayaran', 'Deadline']].concat(L.map(r => [kodeOrd(r), tgl(r.dibuat), r.klien && r.klien.nama || '', r.layanan, r.judul, r.status, r.harga == null ? '' : r.harga, r.status_bayar || 'belum', tgl(r.deadline)]))));
            const sorted = L.slice().sort((a, b) => new Date(b.dibuat) - new Date(a.dibuat));
            const waktu = r => !aktif(r) ? '-' : telat(r) ? '<div class="ps-time"><em class="tl">' + ic('timer') + 'Lewat tenggat</em><div>' + tgl(r.deadline) + '</div></div>' : `<div class="ps-time"><em class="${dekat(r) ? 'or' : 'lv'}">${ic('timer')}${sisaJam(r) === null ? 'Tanpa tenggat' : sisaJam(r) < 24 ? Math.ceil(sisaJam(r)) + ' Jam Tersisa' : Math.ceil(sisaJam(r) / 24) + ' Hari Tersisa'}</em><div>Batas: ${tgl(r.deadline)}</div></div>`;
            const rows = sorted.map(r => { const x = [`<div class="ps-id"><a href="#" data-detail="${r.id}">${kodeOrd(r)}</a><div>${tgl(r.dibuat)}</div></div>`, `${klienCell(r)}`, `<div class="ps-job"><em>${esc(r.layanan)}</em><b>${esc(cut(r.judul, 70))}</b>${fileKlien(r)}${hasilCell(r)}</div>`, (sf => sf ? `<div style="font-size:12px;color:#0a7a4b">Diklaim oleh karyawan</div><b>${esc(sf.nama || sf.id.slice(0, 8))}</b>` : r.spesialis_id ? '<div style="font-size:12px;color:#0a7a4b">Diklaim oleh karyawan</div><b>Karyawan</b>' : (r.status === 'batal' ? '<span style="color:#9a9eac;font-size:12.5px">-</span>' : r.dikonfirmasi ? '<span style="color:#9a9eac;font-size:12.5px">Belum diklaim<br>(ada di Bursa Tugas)</span>' : r.status_bayar === 'lunas' ? `<button type="button" class="du-btn" data-konfirmasi="${r.id}">Konfirmasi &amp; Kirim ke Bursa</button><div style="font-size:12px;color:#0a7a4b;margin-top:4px">Pembayaran sudah lunas</div>` : '<b style="color:#a36a00;font-size:13px">Menunggu pembayaran</b><div style="font-size:12px;color:#6b6f7e">Klien harus bayar penuh dulu</div>'))(staf.find(z => z.id === r.spesialis_id)), waktu(r)]; x.attr = ` data-stage="${r.status}"`; return x; });
            const tab = (v, t, c, cls) => `<button type="button" role="tab" class="${v === '' ? 'on' : ''}" aria-selected="${v === ''}" data-tab="${v}">${t} <i class="n ${cls || ''}">${c}</i></button>`;
            box.innerHTML = stats([['Total Pesanan', L.length + ' <small>Order</small>', 'Semua pesanan di database', 'clip', 'b'], ['Menunggu', n('menunggu') + ' <small>Order</small>', `${L.filter(r => r.status === 'menunggu' && !r.spesialis_id).length} belum diklaim`, 'userwarn', 'o'], ['Dikerjakan', n('dikerjakan') + ' <small>Order</small>', 'Sedang berjalan', 'task', 't'], ['Revisi', n('revisi') + ' <small>Order</small>', 'Menunggu tindak lanjut', 'edit', 'o']])
                + `<section class="card ps-ctl"><div class="ps-tabs" role="tablist" aria-label="Status tugas">${tab('', 'Semua Tugas', L.length)}${tab('menunggu', 'Menunggu', n('menunggu'), 'r')}${tab('dikerjakan', 'Sedang Dikerjakan', n('dikerjakan'), 'b')}${tab('revisi', 'Revisi', n('revisi'), 'o')}${tab('selesai', 'Selesai', n('selesai'), 't')}${tab('batal', 'Batal', n('batal'))}</div><div class="ps-row"><div class="du-search" style="flex:1 1 240px;max-width:292px">${ic('search')}<input data-q type="text" placeholder="Cari ID pesanan, judul, atau klien..." aria-label="Cari pesanan"></div><button type="button" class="du-ref" data-reload aria-label="Muat ulang">${ic('refresh')}</button><button type="button" class="du-ref" data-revisi-baru style="display:none" aria-label="Kirim tugas revisi" title="Kirim tugas revisi"><svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M12 8v8M8 12h8"/></svg></button></div></section>`
                + listCard(['ID &amp; Tanggal', 'Klien', 'Layanan &amp; Judul Tugas', 'Staf yang Mengklaim', 'Sisa Waktu'], rows, `Menampilkan <b>${L.length}</b> pesanan`, 'ps-table');
        };

        /* ===== Data Pembayaran ===== */
        LIVE.bayar = async function () {
            const m = await mulai(); if (!m) return; const { box, L } = m, hari = new Date(); hari.setHours(0, 0, 0, 0);
            const escrow = L.filter(r => r.status_bayar === 'lunas' && aktif(r)), masuk = L.filter(r => lunas(r) && new Date(r.dibuat) >= hari), tunggu = L.filter(r => r.status_bayar !== 'lunas' && r.status !== 'batal'), batal = L.filter(r => r.status === 'batal' && r.status_bayar === 'lunas');
            const tE = jumlah(escrow), pct = st => tE ? jumlah(escrow.filter(r => r.status === st)) / tE * 100 : 0;
            setCsv(() => unduhCSV('pembayaran.csv', [['Kode', 'Tanggal', 'Klien', 'Layanan', 'Judul', 'Harga', 'Pembayaran', 'Status']].concat(L.map(r => [kodeOrd(r), tgl(r.dibuat), r.klien && r.klien.nama || '', r.layanan, r.judul, r.harga == null ? '' : r.harga, r.status_bayar || 'belum', r.status]))));
            const rows = L.slice().sort((a, b) => new Date(b.dibuat) - new Date(a.dibuat)).map(r => [two(`<b>${kodeOrd(r)}</b>`, tgl(r.dibuat)), `<b>${namaKlien(r)}</b>`, two(`<b>${esc(r.layanan)}</b>`, esc(cut(r.judul, 50))), `<select data-bayar="${r.id}">${opts([['belum', 'Belum Dibayar'], ['lunas', 'Lunas']], r.status_bayar || 'belum')}</select>`, pillS(r)]);
            box.innerHTML = stats([['Dana Escrow Aktif', rp(tE), `${escrow.length} pesanan tertahan`, 'lock', 'b'], ['Pembayaran Masuk Hari Ini', rp(jumlah(masuk)), `${masuk.length} pesanan lunas`, 'cash', 't'], ['Menunggu Pembayaran', rp(jumlah(tunggu)), `${tunggu.length} belum dibayar`, 'clock', 'o'], ['Batal / Perlu Refund', batal.length + ' <small>Kasus</small>', rp(jumlah(batal)) + ' ditinjau', 'refund', 'o']])
                + filterBar('Cari kode, klien, layanan...') + listCard(['Pesanan', 'Klien', 'Layanan &amp; Judul', 'Pembayaran', 'Status'], rows, `Menampilkan <b>${L.length}</b> transaksi`)
                + panel('Distribusi Dana Escrow', 'Berdasarkan status pesanan yang sudah lunas tetapi belum selesai', `<div class="bar" style="margin-top:8px"><span style="width:${pct('dikerjakan')}%;background:#0048c7"></span><span style="width:${pct('menunggu')}%;background:#a36a00"></span><span style="width:${pct('revisi')}%;background:#dc2626"></span></div><p style="margin-top:10px;font-size:12.5px;color:#6b6f7e">Dikerjakan ${Math.round(pct('dikerjakan'))}% · Menunggu ${Math.round(pct('menunggu'))}% · Revisi ${Math.round(pct('revisi'))}%</p>`);
        };

        /* ===== Data Komplain ===== */
        LIVE.komplain = async function () {
            const m = await mulai(); if (!m) return; const { box, L } = m, urut = { telat: 0, escrow: 1, revisi: 2 };
            const kasus = L.map(r => ({ r, j: jenisKasus(r) })).filter(k => k.j).sort((a, b) => urut[a.j] - urut[b.j] || tsDl(a.r) - tsDl(b.r)), n = j => kasus.filter(k => k.j === j).length;
            const namaStaf = id => { const s = D.U.find(x => x.id === id); return s ? esc(s.nama || String(id).slice(0, 8)) : 'Belum ditugaskan'; };
            box.innerHTML = stats([['Kasus Terbuka', kasus.length + ' <small>Kasus</small>', kasus.length ? 'Butuh tindak lanjut admin' : 'Tidak ada kasus', 'gavel', 'o'], ['Permintaan Revisi', n('revisi') + ' <small>Kasus</small>', 'Menunggu keputusan', 'edit', 'o'], ['Escrow Tertahan', n('escrow') + ' <small>Kasus</small>', 'Selesai tapi belum lunas', 'lock', 'b'], ['Lewat Tenggat', n('telat') + ' <small>Kasus</small>', 'Pengerjaan terlambat', 'clock', 'o']])
                + filterBar('Cari tiket, kode pesanan, atau nama klien...') + listCard(['Tiket', 'Pesanan', 'Klien &amp; Karyawan', 'Kategori &amp; Deskripsi', 'SLA', 'Aksi'], kasus.map(({ r, j }) => [two(`<b>#TK-${String(r.id).padStart(3, '0')}</b>`, `<span class="pill p-${j === 'revisi' ? 'org' : 'red'}">${KASUS[j]}</span>`), two(`<b>${kodeOrd(r)}</b>`, tgl(r.dibuat)), two(`<b>${namaKlien(r)}</b>`, 'Karyawan: ' + namaStaf(r.spesialis_id)), two(`<b>${esc(r.layanan)}</b>`, esc(cut(infoKasus(r, j), 110))), telat(r) ? '<span class="pill p-red">Lewat tenggat</span>' : dekat(r) ? '<span class="pill p-org">&lt; 24 jam</span>' : `<small>${tgl(r.deadline)}</small>`, `<a class="act primary" href="#" data-act="tangani" data-id="${r.id}">Tangani</a>`]), `Menampilkan <b>${kasus.length}</b> kasus terbuka`);
        };

        /* ===== Data Testimoni ===== */
        LIVE.testimoni = async function () {
            const m = await mulai(); if (!m) return; const { L, U } = m;
            const t = await db.from('testimoni').select('*'), b2 = liveBox(); if (!b2) return;
            if (t.error) {
                const sql = ['create table public.testimoni (', '  id bigint generated always as identity primary key,', '  pesanan_id bigint,', '  klien_id uuid,', '  rating int not null check (rating between 1 and 5),', '  isi text,', '  tampil boolean not null default false,', '  dibuat timestamptz not null default now()', ');', 'alter table public.testimoni enable row level security;', 'create policy "admin kelola" on public.testimoni for all', "  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.peran = 'admin'))", "  with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.peran = 'admin'));", 'create policy "klien tulis" on public.testimoni for insert with check (klien_id = auth.uid());', 'create policy "baca" on public.testimoni for select using (tampil or klien_id = auth.uid());'].join('\n');
                b2.innerHTML = panel('Tabel testimoni belum tersedia', `Halaman ini membaca tabel <b>testimoni</b> di Supabase (${esc(t.error.message)}). Jalankan SQL berikut di SQL Editor, lalu muat ulang halaman.`, `<div class="lx-sql">${esc(sql)}</div><p style="margin-top:12px;font-size:13px;color:#6b6f7e">Ulasan baru masuk lewat tabel ini (kolom <b>rating</b> 1 sampai 5 dan <b>isi</b>). Admin menampilkan atau menyembunyikannya dari halaman ini.</p>`); return;
            }
            const T = (t.data || []).slice().sort((a, b) => new Date(b.dibuat) - new Date(a.dibuat)), tot = T.length;
            const avg = tot ? T.reduce((s, x) => s + (Number(x.rating) || 0), 0) / tot : 0, c = n => T.filter(x => Number(x.rating) === n).length, tampil = T.filter(x => x.tampil).length;
            // Rating Kepuasan bertingkat (sama dengan yang tampil di web): semua bintang dari tugas selesai dijumlahkan.
            // Contoh: rating 3 + rating 2 = 5 bintang = setara 1 klien bintang 5. 100 klien bintang 5 (= 500 bintang) = 1.0, maksimal 5.0.
            // Rating tiap klien tetap tampil apa adanya di daftar; hanya skor gabungannya yang dihitung dari jumlah bintang.
            const bintangTot = T.reduce((s, x) => s + (Number(x.rating) || 0), 0), nKlien = tot, setara = bintangTot / 5;
            const skor = Math.min(5, Math.floor(bintangTot / 500 * 10 + 1e-9) / 10), level = Math.floor(skor), sisaK = skor >= 5 ? 0 : Math.ceil(((level + 1) * 500 - bintangTot) / 5), pLevel = skor >= 5 ? 100 : (bintangTot - level * 500) / 500 * 100;
            b2.innerHTML = stats([['Rating Kepuasan', skor.toFixed(1) + ' <small>/ 5.0</small>', 'Tampil di web • setara ' + setara.toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' klien bintang 5 (rata-rata ' + avg.toLocaleString('id-ID', { maximumFractionDigits: 2 }) + ' dari ' + nKlien + ' rating)', 'star', 'o', pLevel], ['Total Ulasan', tot + ' <small>Ulasan</small>', T.filter(x => x.isi).length + ' dengan komentar', 'chat', 'b'], ['Bintang 5', tot ? Math.round(c(5) / tot * 100) + '%' : '-', c(5) + ' ulasan', 'award', 't', tot ? c(5) / tot * 100 : 0], ['Tampil di Publik', tampil + ' <small>Testimoni</small>', 'Dipilih admin', 'eye', 'b']])
                + filterBar('Cari ulasan atau nama klien...') + listCard(['Klien', 'Layanan', 'Rating', 'Komentar / Cerita Klien', 'Status &amp; Aksi'], T.map(x => { const k = U.find(u => u.id === x.klien_id), o = L.find(r => String(r.id) === String(x.pesanan_id)), rt = Math.max(0, Math.min(5, Number(x.rating) || 0)); return [`<b>${esc(k && k.nama || '-')}</b>`, o ? two(`<b>${esc(o.layanan)}</b>`, kodeOrd(o)) : '-', `<span style="color:#a36a00;white-space:nowrap">${'★'.repeat(rt)}<span style="color:#d1d5db">${'★'.repeat(5 - rt)}</span></span> <b>${rt}</b><br><small style="color:#6b6f7e">${tgl(x.dibuat)}</small>`, x.isi ? `<div style="min-width:240px;max-width:460px;white-space:pre-wrap;word-break:break-word;font-size:13.5px;line-height:1.55;color:#131b2e">“${esc(x.isi)}”</div>` : '<em style="color:#9aa0b0;font-size:13px">Klien hanya memberi bintang, tanpa komentar</em>', `${chip(x.tampil ? 'Tampil di Publik' : 'Disembunyikan', x.tampil ? 'ok' : 'warn')}<br><button type="button" class="du-btn" style="margin-top:8px" data-tampil="${x.id}" data-to="${x.tampil ? 0 : 1}">${x.tampil ? 'Sembunyikan' : 'Tampilkan'}</button>`]; }), `Menampilkan <b>${tot}</b> ulasan`)
                + panel('Progres Rating Kepuasan', 'Setiap 100 klien bintang 5 (= 500 bintang) menambah 1.0 poin, maksimal 5.0. Bintang lain digabung: rating 3 + rating 2 dihitung setara 1 rating 5.', `<p style="margin:8px 0 0;font-size:13.5px"><b>${skor.toFixed(1)} / 5.0</b> · ${nKlien} rating dari tugas selesai · total ${bintangTot} bintang = setara ${setara.toLocaleString('id-ID', { maximumFractionDigits: 1 })} klien bintang 5</p>${prog(pLevel, '#a36a00')}<p style="margin-top:8px;font-size:12.5px;color:#6b6f7e">${skor >= 5 ? 'Skor maksimal 5.0 sudah tercapai.' : 'Butuh sekitar <b>' + sisaK + '</b> rating bintang 5 lagi untuk naik ke ' + (level + 1) + '.0 / 5.0.'}</p>`)
                + panel('Distribusi Rating', '', [5, 4, 3, 2, 1].map(n => `<div style="display:grid;grid-template-columns:90px 1fr 90px;gap:10px;align-items:center;margin-top:8px">${n} Bintang ★${prog(tot ? c(n) / tot * 100 : 0, '#a36a00')}<small>${tot ? Math.round(c(n) / tot * 100) : 0}% (${c(n)})</small></div>`).join(''));
        };

        /* ===== Laporan Transaksi ===== */
        // Pembagian per transaksi: Admin/Platform 35%, Karyawan 55%, Influencer 10% (hanya bila klien memakai kode referral).
        // Pesanan tanpa kode referral: jatah 10% influencer masuk ke Admin (jadi Admin 45%).
        const bagiTx = (r, refMap) => {
            const h = Math.round(Number(r.harga) || 0), kode = refMap[r.id] || '';
            const inf = D.U.find(u => u.peran === 'influencer' && u.kode && String(u.kode).toLowerCase() === String(kode).toLowerCase());
            const karyawan = Math.round(h * BAGI_KARYAWAN), influencer = inf ? Math.round(h * BAGI_INFLUENCER) : 0; // hanya kode milik influencer terdaftar
            return { h, kode, inf, karyawan, influencer, admin: h - karyawan - influencer };
        };
        LIVE.laporan = async function () {
            const m = await mulai(); if (!m) return; const { box, L } = m, now = new Date();
            const rf = await db.from('pesanan').select('id,referral_kode'); if (!liveBox()) return;
            const refOk = !rf.error, refMap = {}; (rf.data || []).forEach(x => { if (x.referral_kode) refMap[x.id] = String(x.referral_kode).trim(); });
            const awal = new Date(now.getFullYear(), now.getMonth(), 1), awalLalu = new Date(now.getFullYear(), now.getMonth() - 1, 1), batasLalu = new Date(Math.min(+awalLalu + (now - awal), +awal));
            const bln = L.filter(r => lunas(r) && new Date(r.dibuat) >= awal).sort((a, b) => new Date(b.dibuat) - new Date(a.dibuat)), lalu = jumlah(L.filter(r => lunas(r) && new Date(r.dibuat) >= awalLalu && new Date(r.dibuat) < batasLalu));
            const B = bln.map(r => bagiTx(r, refMap)), tot = k => B.reduce((t, x) => t + x[k], 0);
            const brut = tot('h'), tAdm = tot('admin'), tKar = tot('karyawan'), tInf = tot('influencer'), nRef = B.filter(x => x.influencer > 0).length, sisaRef = tAdm - Math.round(brut * BAGI_ADMIN);
            const delta = lalu > 0 ? (brut - lalu) / lalu * 100 : null, pA = Math.round(BAGI_ADMIN * 100), pK = Math.round(BAGI_KARYAWAN * 100), pI = Math.round(BAGI_INFLUENCER * 100);
            const bulanTxt = now.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
            const mg = [0, 0, 0, 0, 0]; bln.forEach(r => { mg[Math.min(4, Math.floor((new Date(r.dibuat).getDate() - 1) / 7))] += Number(r.harga) || 0; });
            const mx = Math.max(...mg, 1), minggu = Math.min(4, Math.floor((now.getDate() - 1) / 7)), kat = {};
            bln.forEach(r => { kat[r.layanan] = (kat[r.layanan] || 0) + (Number(r.harga) || 0); });
            const katArr = Object.entries(kat).sort((a, b) => b[1] - a[1]);
            const namaInf = x => x.inf ? x.inf.nama || x.kode : '';
            setCsv(() => unduhCSV('laporan-transaksi.csv', [['Kode', 'Tanggal', 'Klien', 'Layanan', 'Judul', 'Nilai', `Bagian Karyawan (${pK}%)`, `Bagian Admin (${pA}%)`, `Bagian Influencer (${pI}%)`, 'Kode Referral', 'Influencer']].concat(bln.map((r, i) => { const x = B[i]; return [kodeOrd(r), tgl(r.dibuat), r.klien && r.klien.nama || '', r.layanan, r.judul, x.h, x.karyawan, x.admin, x.influencer, x.kode, namaInf(x)]; }))));
            const growth = delta === null ? 'Belum ada pembanding bulan lalu' : `${delta >= 0 ? '+' : '−'}${Math.abs(delta).toLocaleString('id-ID', { maximumFractionDigits: 1 })}% vs periode sama bulan lalu`;
            const pembagian = `<section class="card" style="padding:16px 20px;margin-bottom:16px"><div style="font-size:12px;font-weight:700;letter-spacing:.05em;color:#6b6f7e;margin-bottom:10px">PEMBAGIAN SETIAP TRANSAKSI</div><div style="display:flex;flex-wrap:wrap;gap:10px">`
                + `<span class="du-seg b" style="font-size:13.5px">Admin mendapatkan <b style="margin-left:4px">${pA}%</b></span>`
                + `<span class="du-seg t" style="font-size:13.5px">Karyawan mendapatkan <b style="margin-left:4px">${pK}%</b></span>`
                + `<span class="du-seg o" style="font-size:13.5px">Influencer mendapatkan <b style="margin-left:4px">${pI}%</b>&nbsp;per kode referral</span></div>`
                + `<p style="margin-top:10px;font-size:12.5px;color:#6b6f7e">Nilai diambil dari harga jasa yang dibayar klien. Bila klien tidak memakai kode referral (atau kodenya tidak terdaftar), bagian influencer ${pI}% masuk ke Admin. Pembeli pertama yang memakai kode referral mendapat diskon ${Math.round(DISKON_PERTAMA * 100)}%.${refOk ? '' : ` <b style="color:#b45309">Kolom referral_kode belum ada di tabel pesanan, jadi bagian influencer belum bisa dihitung.</b>`}</p></section>`;
            box.innerHTML = stats([['Omzet Bruto (Bulan Ini)', rp(brut), bln.length + ' transaksi lunas · ' + growth, 'cash', 'b'], [`Net Revenue Admin (${pA}%)`, rp(tAdm), sisaRef > 0 ? `Termasuk ${rp(sisaRef)} dari pesanan tanpa kode referral` : 'Bagian admin / platform', 'percent', 't'], [`Bagian Karyawan (${pK}%)`, rp(tKar), 'Dibayarkan ke pengerja', 'users', 'o'], [`Bagian Influencer (${pI}%)`, rp(tInf), nRef + ' transaksi memakai kode referral', 'mega', 'b']])
                + panel(`Arus Kas Mingguan (${esc(bulanTxt)})`, 'Omzet lunas per minggu kalender', `<div style="display:flex;align-items:flex-end;gap:18px;height:210px;margin-top:12px;padding:0 10px">${mg.map((v, i) => `<div style="flex:1;text-align:center;font-size:12px"><small>${v ? rpRingkas(v) : '-'}</small><div style="height:${Math.max(2, Math.round(v / mx * 150))}px;background:${i === minggu ? '#006b5f' : '#1d5cf0'};border-radius:6px 6px 0 0;margin:4px 0"></div>M${i + 1}${i === minggu ? ' (Aktif)' : ''}</div>`).join('')}</div>`)
                + panel('Omzet per Layanan', `Rata-rata per transaksi ${rp(bln.length ? brut / bln.length : 0)}`, katArr.length ? katArr.map(([k, v]) => `<div style="margin-top:12px"><div style="display:flex;justify-content:space-between"><b style="color:#131b2e">${esc(k)}</b><span>${rp(v)}</span></div>${prog(brut ? v / brut * 100 : 0)}<small style="color:#6b6f7e">${brut ? Math.round(v / brut * 100) : 0}% kontribusi</small></div>`).join('') : '<p style="color:#6b6f7e">Belum ada transaksi bulan ini.</p>')
                + filterBar('Cari kode, klien, layanan...') + pembagian
                + listCard(['Transaksi', 'Klien', 'Layanan &amp; Judul', 'Nilai', `Bagian Karyawan (${pK}%)`, `Bagian Admin (${pA}%)`, `Bagian Influencer (${pI}%)`], bln.map((r, i) => { const x = B[i]; return [two(`<b>${kodeOrd(r)}</b>`, tgl(r.dibuat)), `<b>${namaKlien(r)}</b>`, two(`<b>${esc(r.layanan)}</b>`, esc(cut(r.judul, 50))), `<b>${rp(x.h)}</b>`, `<span style="color:#006b5f">${rp(x.karyawan)}</span>`, `<span style="color:#0048c7">${rp(x.admin)}</span>` + (x.influencer ? '' : `<br><small style="color:#6b6f7e">${pA}% + ${pI}% (${x.kode ? 'kode tidak terdaftar' : 'tanpa kode'})</small>`), x.influencer ? two(`<span style="color:#a36a00;font-weight:600">${rp(x.influencer)}</span>`, esc(namaInf(x)) + ' · ' + esc(x.kode)) : `<span style="color:#9a9eac">-</span><br><small style="color:#9a9eac">${x.kode ? 'Kode ' + esc(x.kode) + ' tidak terdaftar' : 'Tanpa kode referral'}</small>`]; }), `Menampilkan <b>${bln.length}</b> transaksi bulan ini`);
        };

        /* ===== Portal Karyawan ===== */
        const STAFF = [['staff-antrean', 'Ringkasan & Antrean Tugas', 'grid'], ['staff-bursa', 'Bursa Tugas Masuk', 'bolt'], ['staff-aktif', 'Tugas Sedang Dikerjakan', 'task'], ['staff-revisi', 'Permintaan Revisi', 'edit'], ['staff-riwayat', 'Riwayat Pekerjaan', 'history'], ['staff-jadwal', 'Jadwal & Beban Kerja', 'cal'], ['staff-profil', 'Profil Akun', 'user']];
        const STF_INFO = {
            'staff-antrean': ['Ringkasan & Antrean Tugas', 'Tugas yang sedang menjadi tanggung jawab Anda, diurutkan dari tenggat terdekat.'],
            'staff-bursa': ['Bursa Tugas Masuk', 'Pesanan baru yang belum punya karyawan. Ambil sesuai kapasitas Anda (maksimal ' + KAP + ' tugas aktif).'],
            'staff-aktif': ['Tugas Sedang Dikerjakan', 'Tandai selesai setelah hasil kerja diserahkan.'],
            'staff-revisi': ['Permintaan Revisi', 'Pesanan yang diminta revisi oleh klien atau admin.'],
            'staff-riwayat': ['Riwayat Pekerjaan', 'Semua tugas yang sudah Anda selesaikan.'],
            'staff-koleksi': ['Koleksi Berkas & Referensi', 'Bank materi acuan pengerjaan tugas.'],
            'staff-jadwal': ['Jadwal & Beban Kerja', 'Tenggat tugas Anda pada pekan ini.'],
            'staff-profil': ['Profil Akun', 'Data akun Anda.']
        };
        async function muatStaf() {
            const o = await db.from('pesanan').select(SEL), box = liveBox(); if (!box) return null;
            if (o.error) { box.textContent = 'Gagal memuat: ' + o.error.message; return null; }
            const L = o.data || [], me = AUTH.user.id, mine = L.filter(r => r.spesialis_id === me);
            const bursa = L.filter(r => r.status === 'menunggu' && !r.spesialis_id && r.dikonfirmasi).sort((a, b) => tsDl(a) - tsDl(b)), aktifku = mine.filter(r => r.status === 'dikerjakan').sort((a, b) => tsDl(a) - tsDl(b)), revisiku = mine.filter(r => r.status === 'revisi').sort((a, b) => tsDl(a) - tsDl(b)), selesai = mine.filter(r => r.status === 'selesai').sort((a, b) => new Date(b.dibuat) - new Date(a.dibuat));
            D = Object.assign(D || {}, { L }); box.innerHTML = '';
            document.querySelectorAll('[data-badge]').forEach(el => { const n = { 'staff-bursa': bursa.length, 'staff-aktif': aktifku.length, 'staff-revisi': revisiku.length }[el.dataset.badge]; el.textContent = n ? n : ''; el.style.display = n ? '' : 'none'; });
            return { box, L, mine, bursa, aktifku, revisiku, selesai, penuh: mine.filter(aktif).length >= KAP };
        }
        const staffHead = pg => { const [t, d] = STF_INFO[pg]; return headHtml('<b>Portal Karyawan</b>', t, d); };
        const tabelTugas = (list, aksi, kos) => listCard(['ID &amp; Layanan', 'Judul Tugas', 'Klien', 'Tenggat', 'Aksi'], list.map(r => [two(`<b>${kodeOrd(r)}</b>`, esc(r.layanan)), two(`<b>${esc(cut(r.judul, 50))}</b>`, esc(cut(r.catatan || '', 80))), `<b>${namaKlien(r)}</b>`, (telat(r) ? '<span class="pill p-red">Lewat tenggat</span><br>' : dekat(r) ? '<span class="pill p-org">&lt; 24 jam</span><br>' : '') + `<small>${tgl(r.deadline)}</small>`, aksi(r) + ` <a class="act" href="#" data-detail="${r.id}">Detail</a>`]), list.length ? `Menampilkan <b>${list.length}</b> tugas` : kos);
        const btnS = (s, label, id, off) => `<a class="act primary" href="#" data-s="${s}" data-id="${id}"${off ? ' style="opacity:.5;pointer-events:none" title="Kapasitas tugas penuh"' : ''}>${label}</a>`;
        const mulaiStaf = async pg => { const s = await muatStaf(); if (!s) return null; s.box.insertAdjacentHTML('afterbegin', staffHead(pg)); return s; };
        const slot = (n) => ['Slot Terpakai', n + ' <small>/ ' + KAP + '</small>', 'Maksimal ' + KAP + ' tugas aktif', 'gauge', 't', n / KAP * 100];
        LIVE['staff-antrean'] = async function () {
            const s = await mulaiStaf('staff-antrean'); if (!s) return; const { box, mine, bursa, aktifku, revisiku, selesai } = s;
            const antre = mine.filter(r => r.status === 'dikerjakan' || r.status === 'revisi').sort((a, b) => tsDl(a) - tsDl(b));
            box.insertAdjacentHTML('beforeend', stats([['Tugas Aktif', aktifku.length + ' <small>/ ' + KAP + '</small>', 'Slot terpakai', 'task', 't', aktifku.length / KAP * 100], ['Perlu Revisi', revisiku.length + ' <small>Tugas</small>', revisiku.length ? 'Butuh respon' : 'Tidak ada', 'edit', 'o'], ['Bursa Tersedia', bursa.length + ' <small>Tugas</small>', '<a href="#staff-bursa" style="color:#0048c7;font-weight:600">Lihat bursa →</a>', 'bolt', 'b'], ['Total Selesai', selesai.length + ' <small>Tugas</small>', 'Semua waktu', 'checks', 't']]) + tabelTugas(antre, r => r.status === 'revisi' ? btnS('revisi', 'Mulai Revisi', r.id) : btnS('selesai', 'Tandai Selesai', r.id), 'Belum ada tugas. Ambil dari Bursa Tugas.'));
        };
        LIVE['staff-bursa'] = async function () {
            const s = await mulaiStaf('staff-bursa'); if (!s) return; const { box, bursa, penuh, mine } = s;
            box.insertAdjacentHTML('beforeend', stats([['Tugas Tersedia', bursa.length + ' <small>Tugas</small>', 'Belum ada karyawan', 'bolt', 'b'], ['Slot Saya', mine.filter(aktif).length + ' <small>/ ' + KAP + '</small>', penuh ? 'Kapasitas penuh' : 'Masih bisa ambil', 'gauge', 't', mine.filter(aktif).length / KAP * 100]]) + tabelTugas(bursa, r => btnS('ambil', 'Ambil Tugas', r.id, penuh), 'Tidak ada tugas baru saat ini.'));
        };
        LIVE['staff-aktif'] = async function () {
            const s = await mulaiStaf('staff-aktif'); if (!s) return; const { box, aktifku } = s;
            box.insertAdjacentHTML('beforeend', stats([['Sedang Dikerjakan', aktifku.length + ' <small>Tugas</small>', 'Urut tenggat terdekat', 'task', 't'], ['Mendekati Tenggat', aktifku.filter(r => telat(r) || dekat(r)).length + ' <small>Tugas</small>', '< 24 jam atau lewat', 'clock', 'o']]) + tabelTugas(aktifku, r => btnS('selesai', 'Tandai Selesai', r.id), 'Tidak ada tugas yang sedang dikerjakan.'));
        };
        LIVE['staff-revisi'] = async function () {
            const s = await mulaiStaf('staff-revisi'); if (!s) return; const { box, revisiku } = s;
            box.insertAdjacentHTML('beforeend', stats([['Permintaan Revisi', revisiku.length + ' <small>Tugas</small>', revisiku.length ? 'Butuh respon' : 'Tidak ada', 'edit', 'o']]) + tabelTugas(revisiku, r => btnS('revisi', 'Mulai Revisi', r.id), 'Tidak ada permintaan revisi.'));
        };
        async function honorSaya(selesai) {
            const q = await db.from('honor_karyawan').select('jumlah,status').eq('karyawan_id', AUTH.user.id);
            if (q.error) { const t = Math.round(jumlah(selesai.filter(lunas)) * BAGI_KARYAWAN); return { tot: t, byr: 0, sub: 'Perkiraan ' + Math.round(BAGI_KARYAWAN * 100) + '% dari order selesai' }; }
            const tot = (q.data || []).reduce((a, x) => a + (Number(x.jumlah) || 0), 0), byr = (q.data || []).filter(x => x.status === 'dibayar').reduce((a, x) => a + (Number(x.jumlah) || 0), 0);
            return { tot, byr, sub: 'Dibayar ' + rp(byr) + ' · Belum ' + rp(tot - byr) };
        }
        LIVE['staff-riwayat'] = async function () {
            const s = await mulaiStaf('staff-riwayat'); if (!s) return; const { box, selesai } = s; const hn = await honorSaya(selesai); if (!liveBox()) return;
            box.insertAdjacentHTML('beforeend', stats([['Total Tugas Selesai', selesai.length + ' <small>Tugas</small>', 'Semua waktu', 'checks', 't'], ['Honor Didapat', rp(hn.tot), hn.sub, 'cash', 'b']]) + filterBar('Cari kode, judul, atau klien...')
                + listCard(['ID &amp; Tanggal', 'Judul Tugas', 'Klien', 'Layanan', 'Pembayaran'], selesai.map(r => [two(`<b>${kodeOrd(r)}</b>`, tgl(r.dibuat)), `<b>${esc(cut(r.judul, 50))}</b>`, namaKlien(r), esc(r.layanan), chip(r.status_bayar === 'lunas' ? 'Lunas' : 'Belum Dibayar', r.status_bayar === 'lunas' ? 'ok' : 'warn')]), `Menampilkan <b>${selesai.length}</b> tugas`));
        };
        LIVE['staff-koleksi'] = async function () {
            const s = await muatStaf(); if (!s) return; const box = s.box;
            const k = await db.from('koleksi').select('*').order('dibuat', { ascending: false }); if (!liveBox()) return;
            box.insertAdjacentHTML('afterbegin', staffHead('staff-koleksi'));
            if (k.error) { box.insertAdjacentHTML('beforeend', panel('Tabel koleksi belum tersedia', `Halaman ini membaca tabel <b>koleksi</b> di Supabase (${esc(k.error.message)}). Jalankan file <b>eduservice-tambahan.sql</b> di SQL Editor, lalu muat ulang halaman.`, '')); return; }
            const K = k.data || [], kat = [...new Set(K.map(x => x.kategori || 'Lainnya'))];
            box.insertAdjacentHTML('beforeend', stats([['Total Berkas', K.length + ' <small>Berkas</small>', 'Template, syntax, dan panduan', 'book', 'b'], ['Kategori', kat.length + ' <small>Kategori</small>', kat.slice(0, 3).map(esc).join(', ') || '-', 'doc', 't']]) + filterBar('Cari template, syntax, atau panduan...')
                + listCard(['Berkas', 'Kategori', 'Keterangan', 'Tautan'], K.map(x => [`<b>${esc(x.judul)}</b>`, `<span class="du-seg b">${esc(x.kategori || 'Lainnya')}</span>`, esc(x.keterangan || '-'), x.tautan ? `<a class="act primary" href="${esc(x.tautan)}" target="_blank" rel="noopener noreferrer">Buka</a>` : '-']), `Menampilkan <b>${K.length}</b> berkas`)
                + `<p style="margin-top:16px;font-size:13px;color:#6b6f7e">Admin menambah atau mengubah berkas lewat Table Editor Supabase (tabel koleksi).</p>`);
        };
        LIVE['staff-jadwal'] = async function () {
            const s = await mulaiStaf('staff-jadwal'); if (!s) return; const { box, mine } = s, now = new Date();
            const senin = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (now.getDay() + 6) % 7), hari = [...Array(7)].map((_, i) => new Date(senin.getFullYear(), senin.getMonth(), senin.getDate() + i));
            const due = d => mine.filter(r => aktif(r) && r.deadline && new Date(r.deadline).toDateString() === d.toDateString()), fmt = d => d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }), pekan = hari.reduce((t, d) => t + due(d).length, 0);
            box.insertAdjacentHTML('beforeend', stats([['Tugas Aktif', mine.filter(aktif).length + ' <small>/ ' + KAP + '</small>', 'Slot terpakai', 'task', 't', mine.filter(aktif).length / KAP * 100], ['Tenggat Hari Ini', due(now).length + ' <small>Tugas</small>', tglHariIni(), 'cal', 'b'], ['Tenggat Pekan Ini', pekan + ' <small>Tugas</small>', fmt(hari[0]) + ' – ' + fmt(hari[6]), 'timer', 'o'], ['Terlambat', mine.filter(telat).length + ' <small>Tugas</small>', 'Lewat tenggat', 'clock', 'o']])
                + panel('Tenggat pekan ini', '', `<div style="display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">${hari.map(d => { const a = due(d), ini = d.toDateString() === now.toDateString(); return `<div style="border:${ini ? '2px solid #1d5cf0' : '1px solid #ebeaf3'};border-radius:12px;padding:14px;background:#fff"><small style="font-size:11px;letter-spacing:.05em;color:#6b6f7e">${d.toLocaleDateString('id-ID', { weekday: 'long' }).toUpperCase()} ${d.getDate()}${ini ? ' · HARI INI' : ''}</small><h3 style="font-size:16px;margin:4px 0">${a.length} tenggat</h3>${a.map(r => `<p style="margin-top:6px"><b style="color:#131b2e">${esc(cut(r.judul, 26))}</b><small style="display:block;color:#6b6f7e">${esc(r.layanan)} · ${new Date(r.deadline).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</small></p>`).join('') || '<small style="color:#6b6f7e">Tidak ada tenggat</small>'}</div>`; }).join('')}</div>`));
        };
        LIVE['staff-profil'] = async function () {
            const s = await mulaiStaf('staff-profil'); if (!s) return; const hn = await honorSaya(s.selesai); if (!liveBox()) return; const { box, mine, selesai } = s, p = AUTH.prof, f = (l, v) => `<tr><td style="width:220px;color:#6b6f7e;font-weight:600">${l}</td><td><b>${esc(v || '-')}</b></td></tr>`;
            box.insertAdjacentHTML('beforeend', stats([['Tugas Aktif', mine.filter(aktif).length + ' <small>/ ' + KAP + '</small>', 'Slot terpakai', 'task', 't', mine.filter(aktif).length / KAP * 100], ['Honor Didapat', rp(hn.tot), hn.sub, 'cash', 'b']])
                + panel(esc(p.nama || '(tanpa nama)'), p.peran === 'admin' ? 'Administrator' : 'Karyawan', `<table class="du-table"><tbody>${f('Nama', p.nama)}${f('Kode (NIK/Username)', p.kode)}${f('Nomor HP', p.no_hp)}${f('Email', AUTH.user.email)}</tbody></table><p style="margin-top:12px;font-size:12.5px;color:#6b6f7e">Untuk mengubah data akun, hubungi admin.</p>`));
        };

        /* ---------- shell, nama, router ---------- */
        const ADM = ['dashboard', 'data-user', 'karyawan', 'mitra', 'jasa', 'pesanan', 'bayar', 'komplain', 'testimoni', 'laporan'];
        const views = { login: $('#view-login'), app: $('#view-dashboard') };
        const ADM_MENU = $('.menu').innerHTML;
        const beranda = () => AUTH && AUTH.prof.peran === 'admin' ? '#dashboard' : '#staff-antrean';
        function segarkan() { if (LIVE[NOW_PAGE] && liveBox()) return jalankan(NOW_PAGE); }
        function setShell(staff) {
            const nama = AUTH.prof.nama || (staff ? 'Karyawan' : 'Admin'), peran = staff ? 'Karyawan' : 'Administrator', sub = staff ? (AUTH.prof.kode || AUTH.user.email) : AUTH.user.email;
            $('.menu').innerHTML = staff ? STAFF.map(n => `<a href="#${n[0]}" data-nav="${n[0]}">${ic(n[2])}${n[1]}${['staff-bursa', 'staff-aktif', 'staff-revisi'].includes(n[0]) ? ' <span data-badge="' + n[0] + '" style="margin-left:auto;background:#d9e4ff;color:#0048c7;border-radius:999px;padding:1px 8px;font-size:11px;font-weight:700;display:none"></span>' : ''}</a>`).join('') : ADM_MENU;
            $('.side-top .ops span').textContent = staff ? 'PORTAL KARYAWAN' : 'ADMIN OPS';
            $('.nav-label').textContent = staff ? 'Navigasi Tugas' : 'Navigasi Operasional';
            document.querySelector('.me .who b').textContent = nama; document.querySelector('.me .who span').textContent = sub;
            document.querySelector('header .admin .who b').textContent = nama; document.querySelector('header .admin .who span').textContent = peran;
            const srv = document.querySelector('header .server'); if (srv) srv.lastChild.textContent = staff ? 'Portal Karyawan' : 'Server Siaga 99.98%';
            const sb = document.querySelector('header .search'); if (sb) sb.style.visibility = staff ? 'hidden' : '';
            document.querySelector('#logoutModal .lo-who b').textContent = nama; document.querySelector('#logoutModal .lo-who span').textContent = peran;
            const lr = document.querySelector('#logoutModal .lo-row .srv'); if (lr) lr.lastChild.textContent = 'Server Siaga 99.98%';
            document.querySelector('#logoutModal h2').textContent = 'Konfirmasi Keluar Akun';
        }
        /* Realtime: perubahan metode/nomor pencairan karyawan langsung muncul di Data Karyawan Tetap */
        let RT_REK = null, RT_T = null, RT_PEN = null;
        function pasangRealtime() {
            if (RT_REK || !db.channel) return;
            try {
                RT_REK = db.channel('rekening-karyawan').on('postgres_changes', { event: '*', schema: 'public', table: 'rekening_bank' }, () => {
                    clearTimeout(RT_T); RT_T = setTimeout(() => { if (AUTH && NOW_PAGE === 'karyawan' && !document.hidden) segarkan(); }, 400);
                }).subscribe();
            } catch (e) { RT_REK = null; }
            try {
                if (AUTH && AUTH.prof.peran === 'admin' && !RT_PEN) RT_PEN = db.channel('penarikan-admin')
                    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'mitra_withdrawals' }, () => notifPenarikan('Permintaan tarik dana influencer baru'))
                    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'penarikan_honor' }, () => notifPenarikan('Permintaan tarik honor karyawan baru'))
                    .subscribe();
            } catch (e) { RT_PEN = null; }
        }
        function notifPenarikan(msg) {
            muatNotif();
            let t = document.getElementById('notifToast');
            if (!t) { t = document.createElement('div'); t.id = 'notifToast'; t.style.cssText = 'position:fixed;top:20px;right:20px;z-index:99999;background:#131b2e;color:#fff;padding:12px 18px;border-radius:12px;font-size:13.5px;box-shadow:0 8px 24px rgba(0,0,0,.25);max-width:320px'; document.body.appendChild(t); }
            t.textContent = '🔔 ' + msg; t.style.display = 'block'; clearTimeout(t._h); t._h = setTimeout(() => { t.style.display = 'none'; }, 5000);
            setTimeout(() => { if (AUTH && !document.hidden && (NOW_PAGE === 'mitra' || NOW_PAGE === 'karyawan')) segarkan(); }, 600);
        }
        function route() {
            const name = location.hash.replace('#', '') || 'login';
            const staffPg = STAFF.some(n => n[0] === name), admPg = ADM.includes(name);
            if (!AUTH) { views.login.hidden = false; views.app.hidden = true; document.title = 'Masuk ke Admin Command Center | EduService'; if (name !== 'login') { location.hash = '#login'; } return; }
            if (!(admPg && AUTH.prof.peran === 'admin') && !staffPg) { location.hash = beranda(); return; }
            views.login.hidden = true; views.app.hidden = false; pasangRealtime();
            setShell(staffPg);
            document.querySelectorAll('main[data-page]').forEach(m => m.hidden = m.dataset.page !== (staffPg ? 'staff' : name));
            document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('active', a.dataset.nav === name));
            const pgTitle = staffPg ? STF_INFO[name][0] : (document.querySelector(`main[data-page="${name}"] h1`) || {}).textContent;
            document.title = (pgTitle || 'EduService') + ' | EduService';
            const d = document.querySelector('main[data-page="dashboard"] .date'); if (d && d.lastChild) d.lastChild.textContent = tglHariIni();
            NOW_PAGE = name;
            const box = liveBox(); if (box) box.innerHTML = '<p style="padding:24px;color:#6b6f7e">Memuat data…</p>';
            document.getElementById('logoutModal').hidden = true;
            window.scrollTo(0, 0);
            if (D) D.csv = null;
            pasangAksi(name); jalankan(name); muatNotif();
        }
        window.addEventListener('hashchange', route);

        /* ---------- login ke Supabase ---------- */
        const pass = document.getElementById('pass'), toggle = document.getElementById('toggle'), err = document.getElementById('err'), submitBtn = document.querySelector('#loginForm .submit');
        // Cegah autofill browser mengisi login: kosongkan bila bukan diketik pengguna
        (function () {
            const u = document.getElementById('loginUser'); let typed = false;
            [u, pass].forEach(el => el && ['keydown', 'paste'].forEach(ev => el.addEventListener(ev, () => { typed = true; })));
            const clr = () => { if (!typed) [u, pass].forEach(el => { if (el && document.activeElement !== el) el.value = ''; }); };
            [150, 500, 1200, 2500].forEach(t => setTimeout(clr, t));
            window.addEventListener('pageshow', () => { typed = false; clr(); });
        })();
        toggle.addEventListener('click', () => { const show = pass.type === 'password'; pass.type = show ? 'text' : 'password'; toggle.setAttribute('aria-label', show ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'); });
        async function ambilAdmin(user) {
            const { data: p } = await db.from('profiles').select('nama,peran,kode,no_hp').eq('id', user.id).maybeSingle();
            if (!p || !(p.peran === 'admin' || p.peran === 'karyawan')) return null;
            const st = await db.from('profiles').select('status_akun').eq('id', user.id).maybeSingle();
            if (!st.error && st.data && st.data.status_akun === 'dibekukan') return null;
            return { user: user, prof: p };
        }
        async function masuk() {
            const u = document.getElementById('loginUser').value.trim(), say = m => { err.textContent = m; err.hidden = !m; };
            say('');
            if (!u || !pass.value) return say('Isi username/email dan kata sandi terlebih dahulu.');
            const email = u.includes('@') ? u : u.toLowerCase() + '@admin.eduservice.id';
            const lbl = submitBtn.innerHTML; submitBtn.disabled = true; submitBtn.textContent = 'Memproses…';
            try {
                const { data, error } = await db.auth.signInWithPassword({ email: email, password: pass.value });
                if (error) return say(/confirm/i.test(error.message) ? 'Email belum dikonfirmasi. Cek kotak masuk email Anda.' : /fetch|network|failed/i.test(error.message) ? 'Tidak bisa terhubung ke server. Cek internet Anda.' : 'Email atau kata sandi salah.');
                const a = await ambilAdmin(data.user);
                if (!a) { await db.auth.signOut(); return say('Akun ini bukan admin atau karyawan.'); }
                AUTH = a; pingAktif(); pass.value = '';
                if (location.hash === beranda()) route(); else location.hash = beranda();
            } catch (e) { say('Gagal masuk: ' + (e && e.message || 'koneksi bermasalah') + '. Coba lagi.'); }
            finally { submitBtn.disabled = false; submitBtn.innerHTML = lbl; }
        }
        document.getElementById('loginForm').addEventListener('submit', e => { e.preventDefault(); masuk(); });
        submitBtn.type = 'button'; submitBtn.addEventListener('click', masuk);
        document.getElementById('loginUser').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); masuk(); } });
        pass.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); masuk(); } });

        /* ---------- keluar akun ---------- */
        const logoutBtn = document.querySelector('#view-dashboard .out'), modal = document.getElementById('logoutModal');
        const loCancel = document.getElementById('loCancel'), loConfirm = document.getElementById('loConfirm');
        function openLogout() { modal.hidden = false; loCancel.focus(); }
        function closeLogout() { modal.hidden = true; logoutBtn.focus(); }
        logoutBtn.addEventListener('click', openLogout);
        loCancel.addEventListener('click', closeLogout);
        loConfirm.addEventListener('click', () => { modal.hidden = true; AUTH = null; D = null; NOTIF = []; bellRender();Promise.resolve(db.rpc('mitra_offline')).catch(() => { }); Promise.resolve(db.rpc('set_offline')).catch(() => { }).then(() => db.auth.signOut()).finally(() => { if (location.hash === '#login') route(); else location.hash = '#login'; }); });
        modal.addEventListener('click', e => { if (e.target === modal) closeLogout(); });
        document.addEventListener('keydown', e => {
            if (modal.hidden) return;
            if (e.key === 'Escape') closeLogout();
            if (e.key === 'Tab') { const first = loCancel, last = loConfirm; if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); } }
        });

        /* ---------- aksi, filter, dan penyimpanan perubahan ---------- */
        function terapkanFilter() {
            const main = document.querySelector('main[data-page]:not([hidden])'); if (!main) return;
            const q = ((main.querySelector('[data-q]') || {}).value || '').toLowerCase(), gqEl = document.querySelector('header .search input'), gq = gqEl && gqEl.closest('.search').style.visibility !== 'hidden' ? gqEl.value || '' : '', tab = (main.querySelector('[data-tab].on') || { dataset: {} }).dataset.tab || '';
            main.querySelectorAll('tbody tr').forEach(t => { const st = t.dataset.stage, tx = teksBaris(t), sembunyi = (tab && st !== tab) || !tx.includes(q) || !tx.includes(gq.toLowerCase()); t.dataset.fh = sembunyi ? '1' : '0'; const tb = t.closest('table'); if (!tb || !tb._pg) t.hidden = sembunyi; });
            main.querySelectorAll('table.du-table').forEach(tb => { if (tb._pg) { tb._pg.page = 1; paginate(tb); } });
        }
        document.addEventListener('input', e => { if (e.target.matches && (e.target.matches('[data-q]') || e.target.closest('header .search'))) terapkanFilter(); });
        document.addEventListener('change', e => {
            const el = e.target, d = el.dataset || {};
            if (d.status) simpan(db.from('pesanan').update({ status: el.value }).eq('id', d.status));
            else if (d.assign) simpan(db.from('pesanan').update({ spesialis_id: el.value || null }).eq('id', d.assign));
            else if (d.harga) simpan(db.from('pesanan').update({ harga: el.value === '' ? null : Math.max(0, Math.round(Number(el.value))) }).eq('id', d.harga));
            else if (d.bayar) simpan(db.from('pesanan').update({ status_bayar: el.value }).eq('id', d.bayar));
            else if (d.peran) simpan(db.from('profiles').update({ peran: el.value }).eq('id', d.peran));
        });
        document.addEventListener('click', async e => {
            const t = e.target; if (!t.closest) return;
            const tab = t.closest('[data-tab]'); if (tab) { tab.parentElement.querySelectorAll('[data-tab]').forEach(b => { b.classList.toggle('on', b === tab); b.setAttribute('aria-selected', b === tab); }); return terapkanFilter(); }
            if (t.closest('[data-csv]')) { if (D && D.csv) D.csv(); else tabelCsv(); return; }
            if (t.closest('[data-reload]')) return segarkan();
            const tp = t.closest('[data-tampil]'); if (tp) return simpan(db.from('testimoni').update({ tampil: tp.dataset.to === '1' }).eq('id', tp.dataset.tampil));
            const st = t.closest('[data-s]');
            if (st) {
                e.preventDefault(); const id = st.dataset.id, me = AUTH.user.id; let r;
                if (st.dataset.s === 'selesai' && !confirm('Tandai tugas ini sebagai selesai?')) return;
                st.style.pointerEvents = 'none';
                if (st.dataset.s === 'ambil') { r = await db.from('pesanan').update({ spesialis_id: me, status: 'dikerjakan' }).eq('id', id).is('spesialis_id', null).select('id'); if (!r.error && !(r.data && r.data.length)) alert('Tugas ini sudah diambil karyawan lain.'); }
                else if (st.dataset.s === 'selesai') r = await db.from('pesanan').update({ status: 'selesai' }).eq('id', id).eq('spesialis_id', me);
                else r = await db.from('pesanan').update({ status: 'dikerjakan' }).eq('id', id).eq('spesialis_id', me);
                if (r.error) alert('Gagal menyimpan: ' + r.error.message);
                return segarkan();
            }
            const ac = t.closest('[data-act]');
            if (ac && ac.closest('#view-dashboard')) {
                e.preventDefault(); const a = ac.dataset.act;
                if (a === 'pesanan' || a === 'data-user') return (location.hash = '#' + a);
                if (a === 'tangani') return modalTangani(ac.dataset.id);
                if (!D) return;
                if (a === 'tx') modalDaftar('Transaksi Bulan Ini', 'Pesanan yang sudah lunas dan dibuat sejak awal bulan ini (tidak termasuk yang dibatalkan).', D.bulanIni || []);
                if (a === 'escrow') modalDaftar('Saldo Escrow', 'Pesanan lunas yang belum selesai. Dana ditahan sampai pesanan rampung.', D.escrow || []);
                return;
            }
            const a = t.closest('a[href="#"]'); if (a) e.preventDefault();
        });
        document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[role="button"][data-act]')) { e.preventDefault(); e.target.click(); } });

        /* data mengikuti waktu asli */
        let hariAktif = new Date().toDateString();
        setInterval(() => { const h = new Date().toDateString(); if (h !== hariAktif) { hariAktif = h; if (AUTH) route(); } }, 15000);
        setInterval(() => { if (AUTH && NOW_PAGE === 'dashboard' && !document.hidden && !document.querySelector('.lo-backdrop:not([hidden]):not(#logoutModal)') && modal.hidden) LIVE.dashboard(); }, 60000);
        document.addEventListener('visibilitychange', () => { if (!document.hidden && AUTH && NOW_PAGE === 'dashboard' && modal.hidden) LIVE.dashboard(); });
        /* halaman Pembayaran: segarkan berkala agar dana masuk dari DOKU tampil sendiri (dilewati saat admin sedang mengetik/memilih atau ada dialog terbuka) */
        setInterval(() => { const ae = document.activeElement; if (AUTH && NOW_PAGE === 'bayar' && !document.hidden && modal.hidden && !document.querySelector('.lo-backdrop:not([hidden]):not(#logoutModal)') && !(ae && /^(INPUT|SELECT|TEXTAREA)$/.test(ae.tagName))) jalankan('bayar'); }, 20000);
        setInterval(() => { const ae = document.activeElement; if (AUTH && NOW_PAGE === 'pesanan' && !document.hidden && modal.hidden && !document.querySelector('.lo-backdrop:not([hidden]):not(#logoutModal)') && !(ae && /^(INPUT|SELECT|TEXTAREA)$/.test(ae.tagName))) jalankan('pesanan'); }, 10000);

        /*__EXTRA__*/
        /* ===================== FITUR TAMBAHAN ===================== */
        let KOMISI_MITRA = BAGI_INFLUENCER; // perkiraan komisi mitra dari omzet referral; ubah sesuai kebijakan Anda
        const SQL_HINT = 'Jalankan file <b>eduservice-tambahan.sql</b> di SQL Editor Supabase, lalu muat ulang halaman.';
        const hint = (nama, err) => `<p style="margin-top:16px;font-size:13px;color:#6b6f7e">Tabel <b>${nama}</b> belum tersedia (${esc(err)}). ${SQL_HINT}</p>`;

        /* ---------- tombol aksi di kepala halaman ---------- */
        const AKSI = {
            'data-user': [['add-user', 'Tambah Akun', 'adduser', 'pri'], ['csv']], karyawan: [], mitra: [],
            jasa: [['add-layanan', 'Tambah Layanan', 'plus', 'pri'], ['csv']], pesanan: [['csv']], bayar: [], komplain: [], testimoni: [],
            laporan: [['print', 'Cetak / PDF', 'doc', 'lt'], ['csv']], koleksi: [['add-koleksi', 'Tambah Berkas', 'plus', 'pri'], ['csv']]
        };
        function pasangAksi(name) {
            const el = document.querySelector(`main[data-page="${name}"] [data-actions]`); if (!el) return;
            el.innerHTML = (AKSI[name] || []).map(a => a[0] === 'csv' ? `<button type="button" class="du-btn exp" data-csv>${ic('download')}Ekspor CSV</button>` : `<button type="button" class="du-btn ${a[3]}" data-add="${a[0]}">${ic(a[2])}${a[1]}</button>`).join('');
        }

        /* ---------- ekspor CSV generik dari tabel yang tampil ---------- */
        function tabelCsv() {
            const tb = document.querySelector('main[data-page]:not([hidden]) table.du-table');
            if (!tb) { alert('Tidak ada tabel untuk diekspor di halaman ini.'); return; }
            const cell = td => { const s = td.querySelector('select'); if (s) return s.selectedOptions[0] ? s.selectedOptions[0].text : ''; const i = td.querySelector('input'); if (i) return i.value; return td.innerText.replace(/\s*\n\s*/g, ' ').trim(); };
            const ths = [...tb.tHead.rows[0].cells], skip = ths.map(th => /^aksi$/i.test(th.innerText.trim()));
            const pick = a => a.filter((_, i) => !skip[i]);
            const rows = [...tb.tBodies[0].rows].filter(r => !(r.cells.length === 1 && r.cells[0].colSpan > 1)).map(r => pick([...r.cells].map(cell)));
            unduhCSV((NOW_PAGE || 'data') + '.csv', [pick(ths.map(th => th.innerText.trim()))].concat(rows));
        }

        /* ---------- urut kolom + halaman (pagination) ---------- */
        const PGS = {};
        const barisData = tb => [...tb.tBodies[0].rows].filter(r => !(r.cells.length === 1 && r.cells[0].colSpan > 1));
        function sortTb(tb) {
            const st = tb._pg, i = st.col; if (i < 0) return;
            const val = r => { const td = r.cells[i]; if (!td) return ''; const s = td.querySelector('select'); if (s) return s.selectedOptions[0] ? s.selectedOptions[0].text : ''; const n = td.querySelector('input'); if (n) return n.value; return td.innerText.trim(); };
            const num = v => { v = String(v).trim(); if (!/^(rp\s*)?-?[\d.,]+(\s*(order|tugas|akun|%|staf|ulasan|berkas))?$/i.test(v)) return NaN; return parseFloat(v.replace(/[^\d,-]/g, '').replace(',', '.')); };
            const rows = barisData(tb);
            rows.sort((a, b) => { const x = val(a), y = val(b), nx = num(x), ny = num(y); return ((!isNaN(nx) && !isNaN(ny)) ? nx - ny : String(x).localeCompare(String(y), 'id', { numeric: true })) * st.dir; });
            rows.forEach(r => tb.tBodies[0].appendChild(r));
            [...tb.tHead.rows[0].cells].forEach((th, k) => th.setAttribute('aria-sort', k === i ? (st.dir > 0 ? 'ascending' : 'descending') : 'none'));
        }
        function paginate(tb) {
            const st = tb._pg, rows = barisData(tb), ph = [...tb.tBodies[0].rows].filter(r => !rows.includes(r));
            const vis = rows.filter(r => r.dataset.fh !== '1'), pages = Math.max(1, Math.ceil(vis.length / st.size));
            st.page = Math.min(Math.max(1, st.page), pages);
            const a = (st.page - 1) * st.size; rows.forEach(r => r.hidden = true); vis.slice(a, a + st.size).forEach(r => r.hidden = false); ph.forEach(r => r.hidden = vis.length > 0);
            const from = vis.length ? a + 1 : 0, to = Math.min(a + st.size, vis.length), nums = [];
            for (let p = Math.max(1, st.page - 2); p <= Math.min(pages, st.page + 2); p++) nums.push(p);
            const pg = tb._pager; pg.hidden = vis.length <= 10 && st.size === 10;
            pg.innerHTML = `<div class="pp">Menampilkan <b>${from}–${to}</b> dari <b>${vis.length}</b> · Baris <label class="du-sel mini"><select data-size aria-label="Baris per halaman">${[10, 25, 50].map(n => `<option${n === st.size ? ' selected' : ''}>${n}</option>`).join('')}</select></label></div><div class="pg"><button type="button" class="nav" data-pgo="prev" aria-label="Sebelumnya"${st.page <= 1 ? ' disabled' : ''}>${ic('chev').replace('class="i"', 'class="i flip"')}</button>${nums.map(p => `<button type="button" data-pgo="${p}" class="${p === st.page ? 'on' : ''}"${p === st.page ? ' aria-current="page"' : ''}>${p}</button>`).join('')}<button type="button" class="nav" data-pgo="next" aria-label="Berikutnya"${st.page >= pages ? ' disabled' : ''}>${ic('chev')}</button></div>`;
            pg.querySelectorAll('[data-pgo]').forEach(b => b.onclick = () => { const g = b.dataset.pgo; st.page = g === 'prev' ? st.page - 1 : g === 'next' ? st.page + 1 : +g; paginate(tb); });
            pg.querySelector('[data-size]').onchange = e => { st.size = +e.target.value; st.page = 1; paginate(tb); };
        }
        function enhance() {
            const main = document.querySelector('main[data-page]:not([hidden])'); if (!main) return;
            main.querySelectorAll('section.du-list table.du-table').forEach((tb, idx) => {
                if (tb._ok || !tb.tHead || !tb.tBodies[0]) return; tb._ok = true;
                const key = NOW_PAGE + ':' + idx, st = PGS[key] = PGS[key] || { page: 1, size: 10, col: -1, dir: 1 }; tb._pg = st;
                [...tb.tHead.rows[0].cells].forEach((th, i) => { const lab = th.innerText.trim(); if (!lab || /^aksi$/i.test(lab)) return; th.classList.add('srt'); th.tabIndex = 0; th.onclick = () => { st.dir = st.col === i ? -st.dir : 1; st.col = i; sortTb(tb); paginate(tb); }; th.onkeydown = e => { if (e.key === 'Enter') th.click(); }; });
                const pg = document.createElement('div'); pg.className = 'du-pager'; tb.closest('section.du-list').appendChild(pg); tb._pager = pg;
                if (st.col >= 0) sortTb(tb); terapkanFilter(); paginate(tb);
            });
        }
        async function jalankan(name) { if (!LIVE[name]) return; await muatBagi(); await LIVE[name](); if (NOW_PAGE === name) enhance(); }

        /* ---------- notifikasi (lonceng) ---------- */
        let NOTIF = [];
        async function muatNotif() {
            if (!AUTH) return; const o = await db.from('pesanan').select(SEL); if (o.error || !AUTH) return;
            const L = o.data || [], me = AUTH.user.id, adm = AUTH.prof.peran === 'admin', N = [], add = (k, t, r, to) => N.push({ k, t, s: kodeOrd(r) + ' · ' + cut(r.judul, 38), id: r.id, to });
            if (adm) {
                L.filter(telat).forEach(r => add('red', 'Lewat tenggat', r)); L.filter(r => r.status === 'revisi').forEach(r => add('org', 'Permintaan revisi', r));
                L.filter(r => r.status === 'menunggu' && !r.spesialis_id).forEach(r => add('lav', 'Belum ditugaskan', r)); L.filter(r => r.status === 'selesai' && r.status_bayar !== 'lunas').forEach(r => add('org', 'Escrow tertahan', r)); L.filter(dekat).forEach(r => add('org', 'Mendekati tenggat', r));
            } else {
                const mine = L.filter(r => r.spesialis_id === me);
                mine.filter(telat).forEach(r => add('red', 'Lewat tenggat', r, '#staff-aktif')); mine.filter(r => r.status === 'revisi').forEach(r => add('org', 'Permintaan revisi', r, '#staff-revisi')); mine.filter(dekat).forEach(r => add('org', 'Mendekati tenggat', r, '#staff-aktif'));
                const b = L.filter(r => r.status === 'menunggu' && !r.spesialis_id && r.dikonfirmasi).length; if (b) N.push({ k: 'lav', t: 'Tugas baru di bursa', s: b + ' tugas menunggu diambil', to: '#staff-bursa' });
            }
            if (adm) {
                try {
                    const tq = await db.from('penarikan_honor').select('id,karyawan_id,jumlah').eq('status', 'menunggu').order('dibuat', { ascending: false }).limit(30);
                    if (!tq.error && tq.data && tq.data.length) {
                        const pq = await db.from('profiles').select('id,nama').in('id', [...new Set(tq.data.map(x => x.karyawan_id))]); const nm = Object.fromEntries((pq.data || []).map(x => [x.id, x.nama]));
                        tq.data.forEach(x => N.push({ k: 'org', t: 'Tarik honor', s: (nm[x.karyawan_id] || 'Karyawan') + ' · ' + rp(x.jumlah), pid: x.id, to: '#karyawan' }));
                    }
                } catch (e) { }
            }
            if (adm) {
                try {
                    const wq = await db.from('mitra_withdrawals').select('*').order('created_at', { ascending: false }).limit(50);
                    const pend = wq.error ? [] : (wq.data || []).filter(x => x.status !== WD_OK);
                    if (pend.length) {
                        const ids = [...new Set(pend.map(x => mpOwn(x)).filter(Boolean))];
                        const pq = await db.from('mitra_profiles').select('id,full_name').in('id', ids); const nm = Object.fromEntries((pq.data || []).map(x => [x.id, x.full_name]));
                        pend.forEach(x => N.push({ k: 'org', t: 'Tarik dana influencer', s: (nm[mpOwn(x)] || ((D && D.U || []).find(u => u.id === mpOwn(x)) || {}).nama || 'Influencer') + ' · ' + rp(x.amount), pid: 'm' + (x.id != null ? x.id : x.code), to: '#mitra' }));
                    }
                } catch (e) { }
            }
            N.forEach(n => { n.key = n.t + '|' + (n.id != null ? n.id : (n.pid != null ? 'p' + n.pid : n.s)); });
            const dk = 'eduk-notif-x:' + me; let X = []; try { X = JSON.parse(localStorage.getItem(dk) || '[]'); } catch (e) { }
            const ks = new Set(N.map(n => n.key)); X = X.filter(k => ks.has(k)); try { localStorage.setItem(dk, JSON.stringify(X)); } catch (e) { }
            NOTIF = N.filter(n => !X.includes(n.key)); bellRender();
        }
        function bellRender() { const bell = document.querySelector('header .bell'); if (bell) { bell.classList.toggle('has', NOTIF.length > 0); bell.setAttribute('aria-label', 'Notifikasi' + (NOTIF.length ? ` (${NOTIF.length} baru)` : '')); } }
        function hapusNotif(keys) {
            const dk = 'eduk-notif-x:' + (AUTH ? AUTH.user.id : ''); let X = []; try { X = JSON.parse(localStorage.getItem(dk) || '[]'); } catch (e) { }
            keys.forEach(k => { if (!X.includes(k)) X.push(k); }); try { localStorage.setItem(dk, JSON.stringify(X)); } catch (e) { }
            NOTIF = NOTIF.filter(n => !keys.includes(n.key)); bellRender();
        }
        function bukaNotif() {
            const SNAP = NOTIF.slice(0, 40);
            const { m, close } = dialog(`<div class="lo-head"><div><h2>Notifikasi</h2><p data-ncount>${NOTIF.length ? NOTIF.length + ' hal yang perlu perhatian' : 'Tidak ada notifikasi baru.'}</p></div></div>
<div data-nlist style="max-height:55.56vh;overflow:auto">${SNAP.map((n, i) => `<div class="ticket" style="margin-bottom:8px"><div><b><span class="pill p-${n.k}" style="margin-right:6px">${n.t}</span></b><span>${esc(n.s)}</span></div><span style="display:flex;gap:6px;flex-shrink:0"><button type="button" data-ni="${i}">Buka</button><button type="button" data-nd="${i}" aria-label="Hapus notifikasi" title="Hapus">✕</button></span></div>`).join('')}</div>${NOTIF.length > 40 ? `<p style="font-size:12.5px;color:#6b6f7e">+${NOTIF.length - 40} lainnya</p>` : ''}
${dlgBtns(NOTIF.length ? '<button type="button" class="lo-btn" data-nall>Hapus Semua</button>' : '')}`);
            const sisa = () => { const p = m.querySelector('[data-ncount]'); if (p) p.textContent = NOTIF.length ? NOTIF.length + ' hal yang perlu perhatian' : 'Tidak ada notifikasi baru.'; const x = m.querySelector('[data-nall]'); if (x && !NOTIF.length) x.remove(); };
            m.querySelectorAll('[data-nd]').forEach(b => b.onclick = e => { e.stopPropagation(); const n = SNAP[+b.dataset.nd]; if (n) hapusNotif([n.key]); const r = b.closest('.ticket'); if (r) r.remove(); sisa(); });
            const all = m.querySelector('[data-nall]'); if (all) all.onclick = () => { hapusNotif(NOTIF.map(n => n.key)); const l = m.querySelector('[data-nlist]'); if (l) l.innerHTML = ''; sisa(); };
            m.querySelectorAll('[data-ni]').forEach(b => b.onclick = async () => { const n = SNAP[+b.dataset.ni]; close(); if (!n) return; if (AUTH.prof.peran === 'admin' && n.id) { try { await muatData(); } catch (e) { return alert('Gagal memuat: ' + e.message); } modalTangani(n.id); } else if (n.to) location.hash = n.to; });
        }

        /* ---------- lupa kata sandi ---------- */
        submitBtn.insertAdjacentHTML('beforebegin', '<div style="text-align:right;margin:-6px 0 14px"><a href="#" id="lupa" style="font-size:13px;font-weight:600;color:#0048c7">Lupa kata sandi?</a></div>');
        document.getElementById('lupa').addEventListener('click', e => { e.preventDefault(); modalLupa(); });
        function modalLupa() {
            const { m, close } = dialog(`<div class="lo-head"><div><h2>Atur Ulang Kata Sandi</h2><p>Masukkan email akun Anda. Tautan untuk membuat kata sandi baru akan dikirim ke email tersebut.</p></div></div>
<label>EMAIL AKUN<input type="email" data-f="em" placeholder="nama@email.com" autocomplete="email"></label>
<p data-msg role="alert" style="display:none;font-size:13px;margin-top:10px"></p>
<div class="lo-actions" style="margin-top:18px"><button type="button" class="lo-btn lo-cancel" data-x>Batal</button><button type="button" class="lo-btn pri" data-send>Kirim Tautan</button></div>`);
            const msg = (t, ok) => { const p = m.querySelector('[data-msg]'); p.textContent = t; p.style.color = ok ? '#006b5f' : '#dc2626'; p.style.display = 'block'; };
            m.querySelector('[data-send]').onclick = async e => {
                const em = m.querySelector('[data-f="em"]').value.trim(); if (!/^\S+@\S+\.\S+$/.test(em)) return msg('Isi email yang valid.');
                e.target.disabled = true;
                const { error } = await db.auth.resetPasswordForEmail(em, { redirectTo: location.href.split('#')[0] });
                e.target.disabled = false; if (error) return msg('Gagal mengirim: ' + error.message); msg('Tautan sudah dikirim. Cek kotak masuk email Anda (dan folder spam).', true);
            };
        }
        function modalSandiBaru() {
            const { m, close } = dialog(`<div class="lo-head"><div><h2>Buat Kata Sandi Baru</h2><p>Masukkan kata sandi baru untuk akun Anda (minimal 6 karakter).</p></div></div>
<label>KATA SANDI BARU<input type="password" data-f="p1" autocomplete="new-password"></label><label>ULANGI KATA SANDI<input type="password" data-f="p2" autocomplete="new-password"></label>
<p data-msg role="alert" style="display:none;font-size:13px;margin-top:10px;color:#dc2626"></p>
<div class="lo-actions" style="margin-top:18px"><button type="button" class="lo-btn pri" data-save>Simpan Kata Sandi</button></div>`);
            m.querySelector('[data-save]').onclick = async e => {
                const a = m.querySelector('[data-f="p1"]').value, b = m.querySelector('[data-f="p2"]').value, p = m.querySelector('[data-msg]'), say = t => { p.textContent = t; p.style.display = 'block'; };
                if (a.length < 6) return say('Kata sandi minimal 6 karakter.'); if (a !== b) return say('Kedua kata sandi tidak sama.');
                e.target.disabled = true; const { error } = await db.auth.updateUser({ password: a });
                if (error) { e.target.disabled = false; return say('Gagal menyimpan: ' + error.message); }
                close(); alert('Kata sandi berhasil diubah.'); location.hash = '#login';
            };
        }
        db.auth.onAuthStateChange(ev => { if (ev === 'PASSWORD_RECOVERY') setTimeout(modalSandiBaru, 300); });

        /* ---------- akun: tambah dan ubah ---------- */
        function modalAkun() {
            const { m, close } = dialog(`<div class="lo-head"><div><h2>Tambah Akun Baru</h2><p>Akun langsung aktif tanpa konfirmasi email. Pengguna bisa mengganti kata sandi lewat "Lupa kata sandi".</p></div></div>
<label>NAMA LENGKAP<input data-f="nama" autocomplete="off"></label><label>EMAIL ATAU USERNAME<input data-f="email" placeholder="nama@email.com atau username" autocomplete="off"></label>
<label>NOMOR HP (OPSIONAL)<input data-f="hp" inputmode="tel" autocomplete="off"></label><label>PERAN<select data-f="peran">${opts(PERAN, 'klien')}</select></label>
<label>KODE (NIK / USERNAME / KODE REFERRAL, OPSIONAL)<input data-f="kode" autocomplete="off"></label><label>KATA SANDI AWAL (MINIMAL 6 KARAKTER)<input data-f="pw" type="text" autocomplete="off"></label>
<p data-err role="alert" style="display:none;color:#dc2626;font-size:13px;margin-top:10px"></p>
<div class="lo-actions" style="margin-top:18px"><button type="button" class="lo-btn lo-cancel" data-x>Batal</button><button type="button" class="lo-btn pri" data-save>Buat Akun</button></div>`);
            const f = k => m.querySelector(`[data-f="${k}"]`), err = m.querySelector('[data-err]'), say = t => { err.textContent = t; err.style.display = 'block'; };
            m.querySelector('[data-save]').onclick = async e => {
                err.style.display = 'none';
                if (!f('nama').value.trim()) return say('Nama wajib diisi.'); if (!f('email').value.trim()) return say('Email atau username wajib diisi.'); if (f('pw').value.length < 6) return say('Kata sandi minimal 6 karakter.');
                e.target.disabled = true; e.target.textContent = 'Membuat…';
                const { data, error } = await db.functions.invoke('buat-akun', { body: { nama: f('nama').value.trim(), email: f('email').value.trim(), no_hp: f('hp').value.trim(), peran: f('peran').value, kode: f('kode').value.trim(), password: f('pw').value } });
                e.target.disabled = false; e.target.textContent = 'Buat Akun';
                let msg = error ? (error.message || 'Gagal membuat akun.') : data && data.error;
                if (error) { try { const j = await error.context.json(); if (j && j.error) msg = j.error; } catch (_) { if (/send a request|fetch|not found|404/i.test(msg)) msg = 'Fungsi "buat-akun" belum dipasang di Supabase. Ikuti panduan pemasangan Edge Function.'; } }
                if (msg) return say(msg);
                close(); alert('Akun berhasil dibuat.'); segarkan();
            };
        }
        function modalProfil(id) {
            const u = D && D.U && D.U.find(x => x.id === id); if (!u) return;
            const { m, close } = dialog(`<div class="lo-head"><div><h2>Ubah Data Akun</h2><p>${esc(u.nama || '(tanpa nama)')}</p></div></div>
${fotoKlien(u.id) ? `<div style="margin:0 0 12px"><img src="${esc(fotoKlien(u.id))}" alt="Foto profil" style="width:64px;height:64px;border-radius:50%;object-fit:cover"></div>` : ''}<label>NAMA<input data-f="nama" value="${esc(u.nama || '')}"></label><label>NOMOR HP<input data-f="hp" value="${esc(u.no_hp || '')}" inputmode="tel"></label><label>KODE (NIK / USERNAME / KODE REFERRAL)<input data-f="kode" value="${esc(u.kode || '')}"></label>${u.peran === 'karyawan' ? `<div class="lo-info"><p style="font-size:13px"><b>Email:</b> ${esc(u.email_koresp || '-')}<br><b>Almamater:</b> ${esc(u.almamater || '-')}<br><b>Keahlian:</b> ${esc(u.keahlian || '-')}</p></div>` : ''}
<p data-err role="alert" style="display:none;color:#dc2626;font-size:13px;margin-top:10px"></p>
<div class="lo-actions" style="margin-top:18px"><button type="button" class="lo-btn lo-cancel" data-x>Batal</button><button type="button" class="lo-btn pri" data-save>Simpan</button></div>`);
            const f = k => m.querySelector(`[data-f="${k}"]`), err = m.querySelector('[data-err]');
            m.querySelector('[data-save]').onclick = async e => {
                if (!f('nama').value.trim()) { err.textContent = 'Nama wajib diisi.'; err.style.display = 'block'; return; }
                e.target.disabled = true; const { error } = await db.from('profiles').update({ nama: f('nama').value.trim(), no_hp: f('hp').value.trim() || null, kode: f('kode').value.trim() || null }).eq('id', id);
                if (error) { err.textContent = 'Gagal menyimpan: ' + error.message; err.style.display = 'block'; e.target.disabled = false; return; } close(); segarkan();
            };
        }
        const btnUbah = id => `<a class="act" href="#" data-profil="${id}">Ubah</a>`;

        LIVE['data-user'] = async function () {
            const m = await mulai(); if (!m) return; const { box, L, U } = m, n = x => U.filter(r => r.peran === x).length;
            const segK = { klien: ['b', 'cap', 'Klien'], karyawan: ['t', 'briefcase', 'Karyawan'], influencer: ['o', 'mega', 'Influencer'], admin: ['t', 'shieldc', 'Admin'] };
            const rows = U.map(u => {
                const s = segK[u.peran] || ['o', 'user', u.peran || '-'];
                const sek = String(u.sekolah_kampus || u.sekolah || u.kampus || u.asal_sekolah || u.asal_kampus || u.instansi || u.universitas || '').trim();
                const sekCell = (u.peran === 'admin' || u.peran === 'karyawan') ? '' : `<div style="min-width:180px;max-width:240px;line-height:1.5;font-size:13px">${sek ? `<b style="font-weight:500;color:#131b2e">${esc(sek)}</b>` : '<span style="color:#9a9eac">-</span>'}</div>`;
                return [prof(u.nama, '', u.kode, s[0], u.id), sekCell, `<span class="du-seg ${s[0]}">${ic(s[1])}${s[2]}</span>`, `<span class="du-tel">${esc(u.no_hp || '-')}</span>`, statusCell(u)];
            });
            box.innerHTML = stats([['Total Pengguna', U.length + ' <small>Akun</small>', 'Terdaftar di Supabase', 'users', 'b'], ['Klien', n('klien') + ' <small>Akun</small>', 'Pemesan jasa', 'cap', 'b', U.length ? n('klien') / U.length * 100 : 0], ['Karyawan', n('karyawan') + ' <small>Akun</small>', 'Pengerja tugas', 'briefcase', 't', U.length ? n('karyawan') / U.length * 100 : 0], ['Influencer', n('influencer') + ' <small>Akun</small>', 'Mitra referral', 'idcard', 'o', U.length ? n('influencer') / U.length * 100 : 0]])
                + filterBar('Cari nama, sekolah/kampus, nomor HP, atau kode...') + listCard(['ID &amp; Profil Pengguna', 'Sekolah / Kampus', 'Tipe Segmen', 'Kontak (HP)', 'Status Akun'], rows, `Menampilkan <b>${U.length}</b> akun terdaftar`, 'us-tbl');
        };

        /* ---------- Data Mitra: komisi perkiraan + ubah kode ---------- */
        LIVE.mitra = async function () {
            const m = await mulai(); if (!m) return; const { box, U } = m, mit = U.filter(x => x.peran === 'influencer'), ada = mit.filter(x => x.kode).length;
            const rf = await db.from('pesanan').select('id,referral_kode,harga,status,status_bayar'); if (!liveBox()) return;
            const ok = !rf.error, R = ok ? (rf.data || []).filter(r => r.referral_kode) : [];
            const per = x => { const a = R.filter(r => x.kode && String(r.referral_kode).toLowerCase() === String(x.kode).toLowerCase()); return { n: a.length, omzet: jumlah(a.filter(lunas)) }; };
            const km = Math.round(KOMISI_MITRA * 100), totOmzet = jumlah(R.filter(lunas));
            box.innerHTML = stats([['Total Mitra', mit.length + ' <small>Influencer</small>', ada + ' sudah punya kode referral', 'mega', 'b'], ['Pesanan via Referral', ok ? R.length + ' <small>Order</small>' : '-', ok ? 'Semua mitra' : 'Kolom referral_kode belum ada', 'clip', 'o'], ['Omzet via Referral', ok ? rpRingkas(totOmzet) : '-', ok ? 'Pesanan lunas' : 'Jalankan SQL tambahan', 'cash', 'b'], [`Perkiraan Komisi (${km}%)`, ok ? rpRingkas(totOmzet * KOMISI_MITRA) : '-', 'Dari omzet referral lunas', 'percent', 't']])
                + filterBar('Cari nama, kode referral, atau nomor HP...') + listCard(['Mitra', 'Kode Referral', 'No. HP', 'Pesanan', 'Omzet (Lunas)', `Komisi (${km}%)`, 'Aksi'], mit.map(x => { const k = per(x); return [prof(x.nama, '', '', 'o', x.id), x.kode ? `<span class="du-seg b">${esc(x.kode)}</span>` : '<span class="pill p-org">Belum ada kode</span>', `<span class="du-tel">${esc(x.no_hp || '-')}</span>`, ok ? k.n : '-', ok ? `<b>${rp(k.omzet)}</b>` : '-', ok ? `<b>${rp(k.omzet * KOMISI_MITRA)}</b>` : '-', btnUbah(x.id)]; }), `Menampilkan <b>${mit.length}</b> mitra`)
                + (ok ? '' : hint('pesanan.referral_kode', rf.error.message));
        };

        /* ---------- Data Jasa: katalog layanan ---------- */
        LIVE.jasa = async function () {
            const m = await mulai(); if (!m) return; const { box, L } = m;
            const k = await db.from('layanan').select('*').order('nama'); if (!liveBox()) return;
            const ok = !k.error, K = ok ? (k.data || []) : []; D.K = K;
            const g = {}; L.forEach(r => { const n = r.layanan || '(tanpa nama)'; (g[n] = g[n] || []).push(r); });
            const names = [...new Set(K.map(x => x.nama).concat(Object.keys(g)))];
            const rows = names.map(n => {
                const a = g[n] || [], c = K.find(x => x.nama === n), h = a.filter(x => x.harga != null);
                return [`<b>${esc(n)}</b>${c && c.deskripsi ? `<br><small style="color:#6b6f7e">${esc(cut(c.deskripsi, 70))}</small>` : ''}`, c ? rp(c.harga_dasar) : '-', c ? chip(c.aktif ? 'Aktif' : 'Nonaktif', c.aktif ? 'ok' : 'bad') : '<span class="pill p-lav">Dari pesanan</span>', a.length, a.filter(aktif).length, a.filter(x => x.status === 'selesai').length, h.length ? rp(jumlah(h) / h.length) : '-', `<b>${rp(jumlah(a.filter(lunas)))}</b>`,
                c ? `<a class="act" href="#" data-layanan="${c.id}">Ubah</a> <a class="act" href="#" data-layanan-del="${c.id}">Hapus</a>` : (ok ? `<a class="act primary" href="#" data-layanan-add="${esc(n)}">Masukkan ke katalog</a>` : '-')];
            });
            const top = names.map(n => ({ n, c: (g[n] || []).length })).sort((a, b) => b.c - a.c)[0];
            box.innerHTML = stats([['Layanan di Katalog', (ok ? K.length : names.length) + ' <small>Jenis</small>', ok ? K.filter(x => x.aktif).length + ' aktif dijual' : 'Katalog belum aktif', 'book', 'b'], ['Paling Laris', top && top.c ? esc(cut(top.n, 18)) : '-', top && top.c ? top.c + ' pesanan' : 'Belum ada pesanan', 'award', 't'], ['Pesanan Aktif', L.filter(aktif).length + ' <small>Order</small>', 'Semua layanan', 'task', 'o'], ['Total Omzet', rpRingkas(jumlah(L.filter(lunas))), 'Pesanan lunas', 'cash', 'b']])
                + filterBar('Cari nama layanan...') + listCard(['Layanan', 'Harga Dasar', 'Status', 'Total Pesanan', 'Aktif', 'Selesai', 'Harga Rata-rata', 'Omzet (Lunas)', 'Aksi'], rows, `Menampilkan <b>${names.length}</b> layanan`) + (ok ? '' : hint('layanan', k.error.message));
        };
        function modalLayanan(id, nama) {
            const c = id ? (D.K || []).find(x => String(x.id) === String(id)) : null;
            const { m, close } = dialog(`<div class="lo-head"><div><h2>${c ? 'Ubah' : 'Tambah'} Layanan</h2><p>Layanan di katalog bisa dipilih klien saat memesan.</p></div></div>
<label>NAMA LAYANAN<input data-f="nama" value="${esc(c ? c.nama : nama || '')}"></label><label>DESKRIPSI (OPSIONAL)<input data-f="desk" value="${esc(c ? c.deskripsi || '' : '')}"></label>
<label>HARGA DASAR (RP)<input data-f="harga" type="number" min="0" step="1000" value="${c ? c.harga_dasar : 0}"></label>
<label style="display:flex;gap:8px;align-items:center;margin-top:14px"><input data-f="aktif" type="checkbox" style="width:auto;margin:0"${!c || c.aktif ? ' checked' : ''}> Aktif dijual</label>
<p data-err role="alert" style="display:none;color:#dc2626;font-size:13px;margin-top:10px"></p>
<div class="lo-actions" style="margin-top:18px"><button type="button" class="lo-btn lo-cancel" data-x>Batal</button><button type="button" class="lo-btn pri" data-save>Simpan</button></div>`);
            const f = k => m.querySelector(`[data-f="${k}"]`), err = m.querySelector('[data-err]');
            m.querySelector('[data-save]').onclick = async e => {
                const row = { nama: f('nama').value.trim(), deskripsi: f('desk').value.trim() || null, harga_dasar: Math.max(0, Number(f('harga').value) || 0), aktif: f('aktif').checked };
                if (!row.nama) { err.textContent = 'Nama layanan wajib diisi.'; err.style.display = 'block'; return; }
                e.target.disabled = true; const { error } = c ? await db.from('layanan').update(row).eq('id', c.id) : await db.from('layanan').insert(row);
                if (error) { err.textContent = 'Gagal menyimpan: ' + error.message; err.style.display = 'block'; e.target.disabled = false; return; } close(); segarkan();
            };
        }

        /* ---------- Pembayaran: catat rilis dan refund ---------- */
        LIVE.bayar = async function () {
            const m = await mulai(); if (!m) return; const { box, L } = m, hari = new Date(); hari.setHours(0, 0, 0, 0);
            const dl = await db.from('dana_log').select('*'); const nt = await db.from('doku_notifikasi').select('*'); if (!liveBox()) return;
            const NT = nt.error ? [] : (nt.data || []), wkt = x => new Date(x.dibayar_pada || x.dibuat || 0), notif = r => NT.filter(x => String(x.pesanan_id) === String(r.id) && /success|paid|lunas|berhasil|settle/i.test(x.status || '')).sort((a, b) => wkt(b) - wkt(a))[0];
            const okD = !dl.error, DL = okD ? (dl.data || []) : []; D.DL = DL; const sj = a => a.reduce((t, x) => t + (Number(x.jumlah) || 0), 0), rl = DL.filter(x => x.jenis === 'rilis'), rlHari = rl.filter(x => new Date(x.dibuat || x.created_at) >= hari);
            const done = (id, j) => DL.find(x => String(x.pesanan_id) === String(id) && x.jenis === j);
            const escrow = L.filter(r => r.status_bayar === 'lunas' && aktif(r)), masuk = L.filter(r => lunas(r) && new Date(r.dibuat) >= hari), tunggu = L.filter(r => r.status_bayar !== 'lunas' && r.status !== 'batal');
            const perluRefund = L.filter(r => r.status === 'batal' && r.status_bayar === 'lunas' && !done(r.id, 'refund')), tE = jumlah(escrow), pct = st => tE ? jumlah(escrow.filter(r => r.status === st)) / tE * 100 : 0;
            const labelMetode = v => { v = String(v || '').trim(); if (!v) return ''; const u = v.toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim(); const w = [[/\bDANA\b/, 'DANA'], [/\bOVO\b/, 'OVO'], [/SHOPEE/, 'ShopeePay'], [/GO ?PAY/, 'GoPay'], [/LINK ?AJA/, 'LinkAja'], [/QRIS/, 'QRIS'], [/ALFAMART/, 'Alfamart'], [/INDOMARET/, 'Indomaret'], [/CREDIT|CARD|KARTU/, 'Kartu Kredit']]; for (const [re, t] of w) if (re.test(u)) return t; const b = u.match(/\b(BCA|MANDIRI|BNI|BRI|BSI|CIMB|PERMATA|DANAMON|BTN|MUAMALAT|SINARMAS|MAYBANK|BJB)\b/); if (b) return (/VIRTUAL|\bVA\b/.test(u) ? 'Virtual Account ' : 'Transfer ') + b[1]; return v; };
            const danaAksi = r => { if (!okD) return ''; if (r.status === 'batal' && r.status_bayar === 'lunas') { const d = done(r.id, 'refund'); return d ? chip('Refund ' + rp(d.jumlah), 'warn') : `<a class="act primary" href="#" data-dana="${r.id}" data-jenis="refund">Catat Refund</a>`; } return ''; };
            const totalHarga = r => { const d = done(r.id, 'rilis'), n = notif(r), tg = d ? (d.dibuat || d.created_at) : (n ? (n.dibayar_pada || n.dibuat) : r.dibayar_pada), a = danaAksi(r); return `<b>${rp(r.harga)}</b>` + (tg ? `<br><small style="color:#6b6f7e;font-size:11px">${d ? 'Dirilis ' : 'Dibayar '}${tgl(tg)}</small>` : '') + (a ? `<div style="margin-top:6px">${a}</div>` : ''); };
            const bayarOto = r => { const n = notif(r), ls = r.status_bayar === 'lunas' || !!n, otomatis = ls && (r.dibayar_pada || n), met = labelMetode(n ? (n.metode || n.kanal || r.metode_bayar) : r.metode_bayar), h = Math.round(Number(r.harga) || 0), j = Math.round(Number(r.jumlah_dibayar) || 0);
                let cat = ''; if (ls && h && j) { cat = j === h ? '<small style="display:block;color:#0a7a4b;margin-top:4px">Pas dengan tagihan</small>' : j < h ? `<small style="display:block;color:#b45309;margin-top:4px">Kurang ${rp(h - j)} dari tagihan</small>` : `<small style="display:block;color:#b45309;margin-top:4px">Lebih ${rp(j - h)} dari tagihan</small>`; }
                const pil = ls ? chip('Lunas', 'ok') : chip(r.status === 'batal' ? 'Batal' : 'Menunggu', 'warn');
                const blm = (r.status === 'selesai' && !ls) ? '<small style="display:block;margin-top:4px;color:#b45309">Selesai, belum dibayar klien</small>' : ''; const mt = met ? `<small style="display:block;margin-top:4px;font-weight:600;color:#131b2e">via ${esc(met)}</small>` : ''; return `<div data-bayar-wrap="${r.id}">${pil}${mt}${cat}${blm}</div>`; };
            const rows = L.slice().sort((a, b) => new Date(b.dibuat) - new Date(a.dibuat)).map(r => [two(`<b>${kodeOrd(r)}</b>`, tgl(r.dibuat)), `<b>${namaKlien(r)}</b>`, two(`<b>${esc(r.layanan)}</b>`, esc(cut(r.judul, 50))), bayarOto(r), totalHarga(r)]);
            box.innerHTML = stats([['Dana Escrow Aktif', rp(tE + sj(rl)), `${escrow.length + rl.length} pesanan tertahan`, 'lock', 'b'], ['Pembayaran Masuk Hari Ini', rp(jumlah(masuk) + sj(rlHari)), `${masuk.length + rlHari.length} pesanan lunas`, 'cash', 't'], ['Menunggu Pembayaran', rp(jumlah(tunggu)), `${tunggu.length} belum dibayar`, 'clock', 'o'], ['Batal / Perlu Refund', perluRefund.length + ' <small>Kasus</small>', rp(jumlah(perluRefund)) + ' belum direfund', 'refund', 'o']])
                + filterBar('Cari kode, klien, layanan...') + listCard(['Pesanan', 'Klien', 'Layanan &amp; Judul', 'Pembayaran', 'Total Harga'], rows, `Menampilkan <b>${L.length}</b> transaksi`, 'by-tbl')
                + panel('Distribusi Dana Escrow', 'Berdasarkan status pesanan yang sudah lunas tetapi belum selesai', `<div class="bar" style="margin-top:8px"><span style="width:${pct('dikerjakan')}%;background:#0048c7"></span><span style="width:${pct('menunggu')}%;background:#a36a00"></span><span style="width:${pct('revisi')}%;background:#dc2626"></span></div><p style="margin-top:10px;font-size:12.5px;color:#6b6f7e">Dikerjakan ${Math.round(pct('dikerjakan'))}% · Menunggu ${Math.round(pct('menunggu'))}% · Revisi ${Math.round(pct('revisi'))}%</p>`)
                + (okD ? '' : hint('dana_log', dl.error.message));
        };
        function modalDana(id, jenis) {
            const r = D.L.find(x => String(x.id) === String(id)); if (!r) return; const rilis = jenis === 'rilis', def = rilis ? '' : Math.round(r.harga || 0);
            const { m, close } = dialog(`<div class="lo-head"><div><h2>Catat ${rilis ? 'Pencairan Dana' : 'Refund'}</h2><p>${kodeOrd(r)} · ${esc(r.layanan)} · ${namaKlien(r)}</p></div></div>
<div class="lo-info"><p style="font-size:13px">${rilis ? 'Jumlah yang Anda isi dicatat dengan tanggal hari ini dan ditambahkan ke Dana Escrow Aktif.' : 'Mencatat dana yang dikembalikan ke klien.'} Ini hanya <b>catatan pembukuan</b>. Transfer uang dilakukan terpisah lewat bank atau e-wallet Anda.</p></div>
<label>JUMLAH (RP)<input data-f="jml" type="number" min="0" step="1000" value="${def}"></label><label>CATATAN (OPSIONAL)<input data-f="cat" placeholder="Contoh: transfer BCA 08.15"></label>
<p data-err role="alert" style="display:none;color:#dc2626;font-size:13px;margin-top:10px"></p>
<div class="lo-actions" style="margin-top:18px"><button type="button" class="lo-btn lo-cancel" data-x>Batal</button><button type="button" class="lo-btn pri" data-save>Simpan Catatan</button></div>`);
            const err = m.querySelector('[data-err]');
            m.querySelector('[data-save]').onclick = async e => {
                const jm = Number(m.querySelector('[data-f="jml"]').value) || 0; if (rilis && jm <= 0) { err.textContent = 'Isi jumlah lebih dari 0.'; err.style.display = 'block'; return; } e.target.disabled = true; const { error } = await db.from('dana_log').insert({ pesanan_id: r.id, jenis, jumlah: Math.max(0, jm), catatan: m.querySelector('[data-f="cat"]').value.trim() || null });
                if (error) { err.textContent = 'Gagal menyimpan: ' + error.message; err.style.display = 'block'; e.target.disabled = false; return; } close(); segarkan();
            };
        }

        /* ---------- Koleksi untuk admin ---------- */
        LIVE.koleksi = async function () {
            const box = liveBox(); if (!box) return;
            const k = await db.from('koleksi').select('*').order('dibuat', { ascending: false }); if (!liveBox()) return;
            const ok = !k.error, K = ok ? (k.data || []) : []; D = D || {}; D.KO = K; const kat = [...new Set(K.map(x => x.kategori || 'Lainnya'))];
            box.innerHTML = headHtml('<b>Operasional</b> / Konten', 'Koleksi Berkas &amp; Referensi', 'Kelola template, syntax, dan panduan yang bisa dibuka karyawan di portal mereka.', true)
                + stats([['Total Berkas', K.length + ' <small>Berkas</small>', 'Template, syntax, dan panduan', 'book', 'b'], ['Kategori', kat.length + ' <small>Kategori</small>', kat.slice(0, 3).map(esc).join(', ') || '-', 'doc', 't']])
                + filterBar('Cari judul, kategori, atau keterangan...') + listCard(['Berkas', 'Kategori', 'Keterangan', 'Tautan', 'Aksi'], K.map(x => [`<b>${esc(x.judul)}</b>`, `<span class="du-seg b">${esc(x.kategori || 'Lainnya')}</span>`, esc(x.keterangan || '-'), x.tautan ? `<a class="act" href="${esc(x.tautan)}" target="_blank" rel="noopener noreferrer">Buka</a>` : '-', `<a class="act" href="#" data-koleksi="${x.id}">Ubah</a> <a class="act" href="#" data-koleksi-del="${x.id}">Hapus</a>`]), `Menampilkan <b>${K.length}</b> berkas`)
                + (ok ? '' : hint('koleksi', k.error.message));
            pasangAksi('koleksi');
        };
        function modalKoleksi(id) {
            const c = id ? (D.KO || []).find(x => String(x.id) === String(id)) : null;
            const { m, close } = dialog(`<div class="lo-head"><div><h2>${c ? 'Ubah' : 'Tambah'} Berkas</h2><p>Tautan bisa berupa alamat Google Drive atau file lain yang bisa dibuka karyawan.</p></div></div>
<label>JUDUL<input data-f="judul" value="${esc(c ? c.judul : '')}"></label><label>KATEGORI<input data-f="kat" value="${esc(c ? c.kategori || '' : 'Template PPT')}" placeholder="Template PPT, Syntax, Panduan..."></label>
<label>KETERANGAN (OPSIONAL)<input data-f="ket" value="${esc(c ? c.keterangan || '' : '')}"></label><label>TAUTAN (OPSIONAL)<input data-f="url" value="${esc(c ? c.tautan || '' : '')}" placeholder="https://..."></label>
<p data-err role="alert" style="display:none;color:#dc2626;font-size:13px;margin-top:10px"></p>
<div class="lo-actions" style="margin-top:18px"><button type="button" class="lo-btn lo-cancel" data-x>Batal</button><button type="button" class="lo-btn pri" data-save>Simpan</button></div>`);
            const f = k => m.querySelector(`[data-f="${k}"]`), err = m.querySelector('[data-err]'), say = t => { err.textContent = t; err.style.display = 'block'; };
            m.querySelector('[data-save]').onclick = async e => {
                const row = { judul: f('judul').value.trim(), kategori: f('kat').value.trim() || 'Lainnya', keterangan: f('ket').value.trim() || null, tautan: f('url').value.trim() || null };
                if (!row.judul) return say('Judul wajib diisi.'); if (row.tautan && !/^https?:\/\//i.test(row.tautan)) return say('Tautan harus diawali http:// atau https://');
                e.target.disabled = true; const { error } = c ? await db.from('koleksi').update(row).eq('id', c.id) : await db.from('koleksi').insert(row);
                if (error) { say('Gagal menyimpan: ' + error.message); e.target.disabled = false; return; } close(); segarkan();
            };
        }

        /* ---------- detail pesanan: percakapan dan berkas hasil ---------- */
        async function modalPesanan(id) {
            const o = await db.from('pesanan').select(SEL).eq('id', id).maybeSingle(); const r = o.data;
            if (!r) return alert('Pesanan tidak ditemukan' + (o.error ? ': ' + o.error.message : '.'));
            const me = AUTH.user.id, adm = AUTH.prof.peran === 'admin', boleh = adm || r.spesialis_id === me;
            const { m } = dialog(`<div class="lo-head"><div><h2>${kodeOrd(r)}</h2><p>${esc(r.layanan)} · ${esc(r.judul)} · Klien: ${fotoKlien(r.klien && r.klien.id) ? `<img src="${esc(fotoKlien(r.klien.id))}" alt="" style="width:22px;height:22px;border-radius:50%;object-fit:cover;vertical-align:middle;margin-right:6px">` : ''}${namaKlien(r)}</p></div></div>
<div class="lo-info" style="margin-bottom:12px"><div class="lo-row" style="margin:0"><span>Status: ${pillS(r)}</span><span>Tenggat: <b>${tgl(r.deadline)}</b></span></div>${r.catatan ? `<p style="margin-top:8px;font-size:12.5px;color:#6b6f7e">${esc(r.catatan)}</p>` : ''}</div>
${adm ? `<div class="lo-info" data-tagihan style="margin-bottom:12px"><b style="font-size:14px">Tagihan DOKU</b><p style="font-size:12.5px;color:#6b6f7e;margin:6px 0">Klien: <b>${namaKlien(r)}</b> · Layanan: <b>${esc(r.layanan)}</b> · Tugas: <b>${esc(r.judul)}</b></p><div data-form-nominal><label>NOMINAL YANG DISEPAKATI LEWAT WA (Rp)<input data-f="nominal" type="number" min="1000" step="1000" value="${r.harga == null ? '' : r.harga}"></label><button type="button" class="lo-btn pri" data-buat-tagihan style="margin-top:8px">Buat Tagihan</button></div><div data-hasil-tagihan style="margin-top:8px;font-size:13px"></div></div>` : ''}
${adm ? '' : `<h3 style="font-size:14px;margin:10px 0 4px">Percakapan</h3><div class="lx-thread" data-thread>Memuat…</div>
<div style="display:flex;gap:8px;margin-top:8px"><input data-f="msg" placeholder="Tulis pesan..." style="margin:0;flex:1"><button type="button" class="lo-btn pri" data-sendmsg>Kirim</button></div>
<h3 style="font-size:14px;margin:16px 0 4px">Berkas Hasil Pengerjaan</h3><div class="lx-thread" data-files>Memuat…</div>
${boleh ? `<div style="display:flex;gap:8px;margin-top:8px;align-items:center"><input data-f="file" type="file" style="margin:0;flex:1"><button type="button" class="lo-btn pri" data-upload>Unggah</button></div>` : '<p style="font-size:12.5px;color:#6b6f7e;margin-top:6px">Hanya karyawan yang ditugaskan atau admin yang bisa mengunggah berkas.</p>'}`}
<p data-err role="alert" style="display:none;color:#dc2626;font-size:13px;margin-top:10px"></p>${dlgBtns('')}`, true);
            const f = k => m.querySelector(`[data-f="${k}"]`), err = m.querySelector('[data-err]'), say = t => { err.textContent = t; err.style.display = t ? 'block' : 'none'; };
            if (adm) {
                const T = m.querySelector('[data-hasil-tagihan]'), nb = m.querySelector('[data-buat-tagihan]');
                /* Setelah tagihan dibuat: kolom nominal + tombol hilang, nominal menetap sebagai teks */
                let terkunci = false;
                const kunci = n => {
                    terkunci = true;
                    const fm = m.querySelector('[data-form-nominal]');
                    if (fm) fm.outerHTML = `<div data-nominal-tetap style="margin:10px 0 2px;font-size:13px;color:#434654">Nominal tagihan (tetap)<div style="font-size:20px;font-weight:700;color:#131b2e;margin-top:2px">${rp(n)}</div></div>`;
                    const dl = m.querySelector('[data-pakai-diskon]'); if (dl) dl.remove();
                };
                const tampil = link => {
                    if (!link) { T.innerHTML = ''; return; }
                    const no = waNo(r.klien && r.klien.no_hp), teks = encodeURIComponent('Halo ' + ((r.klien && r.klien.nama) || '') + ', berikut tagihan untuk ' + r.layanan + ' (' + r.judul + '): ' + link);
                    T.innerHTML = 'Link bayar: <a href="' + esc(link) + '" target="_blank" rel="noopener noreferrer">buka</a>' + (no ? ' · <a href="https://wa.me/' + no + '?text=' + teks + '" target="_blank" rel="noopener noreferrer">Kirim ke klien lewat WA</a>' : '');
                };
                db.from('pesanan').select('*').eq('id', r.id).maybeSingle().then(x => {
                    if (!x || x.error || !x.data) return; tampil(x.data.link_bayar); if (x.data.link_bayar && Number(x.data.harga) > 0) kunci(Number(x.data.harga));
                    const dp = Number(x.data.diskon_persen) || 0, box = m.querySelector('[data-tagihan]'); if (!dp || !box) return;
                    const awal = Number(x.data.harga_awal) || null;
                    box.insertAdjacentHTML('beforeend', `<p data-info-diskon style="margin-top:8px;font-size:12.5px;color:#0a7a4b">Klien ini pembeli pertama dengan kode referral <b>${esc(x.data.referral_kode || '')}</b> → dapat diskon <b>${dp}%</b>.${awal ? ` Harga normal ${rp(awal)}, setelah diskon ${rp(x.data.harga)}.` : ''} <a href="#" data-pakai-diskon style="font-weight:600;color:#0048c7">Hitung diskon dari nominal di atas</a></p>`);
                    const lk = box.querySelector('[data-pakai-diskon]'); if (terkunci) { if (lk) lk.remove(); } else if (lk) lk.onclick = e => { e.preventDefault(); const n = Number(f('nominal').value) || 0; if (n > 0) f('nominal').value = Math.round(n * (100 - dp) / 100); };
                });
                nb.onclick = async () => {
                    const n = Math.round(Number(f('nominal').value));
                    if (!(n >= 1000)) return say('Nominal minimal Rp 1.000.');
                    nb.disabled = true; say('');
                    const { data, error } = await db.functions.invoke('buat-tagihan', { body: { pesanan_id: r.id, nominal: n } });
                    nb.disabled = false;
                    if (error || !data || data.error) return say('Gagal membuat tagihan: ' + (error ? error.message : (data && data.error) || 'tidak ada respons'));
                    r.harga = n; tampil(data.link); kunci(n);
                };
            }
            const who = x => x.pengirim_id === me ? 'Anda' : (r.klien && x.pengirim_id === r.klien.id) ? 'Klien' : x.pengirim_id === r.spesialis_id ? 'Karyawan' : 'Admin';
            async function muat() {
                const [ps, hk] = await Promise.all([db.from('pesan').select('*').eq('pesanan_id', id).order('dibuat'), db.from('hasil_kerja').select('*').eq('pesanan_id', id).order('dibuat', { ascending: false })]);
                const th = m.querySelector('[data-thread]'), fl = m.querySelector('[data-files]'); if (!th) return;
                th.innerHTML = ps.error ? `Tabel pesan belum tersedia. ${SQL_HINT}` : (ps.data || []).map(x => `<div class="lx-msg"><b>${who(x)}</b><small>${tgl(x.dibuat)}</small><div>${esc(x.isi)}</div></div>`).join('') || '<small style="color:#6b6f7e">Belum ada pesan.</small>'; th.scrollTop = th.scrollHeight;
                if (hk.error) { fl.innerHTML = `Tabel hasil_kerja belum tersedia. ${SQL_HINT}`; return; }
                const urls = await Promise.all((hk.data || []).map(x => db.storage.from('hasil-kerja').createSignedUrl(x.path, 3600)));
                fl.innerHTML = (hk.data || []).map((x, i) => `<div class="lx-msg" style="display:flex;justify-content:space-between;gap:8px;align-items:center"><span><b>${esc(x.nama_file)}</b><small>${tgl(x.dibuat)}</small></span><span>${urls[i] && urls[i].data ? `<a class="act" href="${esc(urls[i].data.signedUrl)}" target="_blank" rel="noopener noreferrer">Unduh</a>` : ''}${x.pengunggah_id === me || adm ? ` <a class="act" href="#" data-hapus="${x.id}" data-path="${esc(x.path)}">Hapus</a>` : ''}</span></div>`).join('') || '<small style="color:#6b6f7e">Belum ada berkas.</small>';
                fl.querySelectorAll('[data-hapus]').forEach(a => a.onclick = async e => { e.preventDefault(); if (!confirm('Hapus berkas ini?')) return; await db.storage.from('hasil-kerja').remove([a.dataset.path]); const d = await db.from('hasil_kerja').delete().eq('id', a.dataset.hapus); say(d.error ? 'Gagal menghapus: ' + d.error.message : ''); muat(); });
            }
            const kirim = async () => { const t = f('msg').value.trim(); if (!t) return; say(''); const { error } = await db.from('pesan').insert({ pesanan_id: r.id, isi: t }); if (error) return say('Gagal mengirim: ' + error.message); f('msg').value = ''; muat(); };
            if (!adm) { m.querySelector('[data-sendmsg]').onclick = kirim; f('msg').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); kirim(); } }; }
            const up = m.querySelector('[data-upload]');
            if (up) up.onclick = async () => {
                const file = f('file').files[0]; if (!file) return say('Pilih berkas terlebih dahulu.'); if (file.size > 25 * 1024 * 1024) return say('Ukuran berkas maksimal 25 MB.');
                say(''); up.disabled = true; up.textContent = 'Mengunggah…';
                const path = `${r.id}/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, '_')}`, u = await db.storage.from('hasil-kerja').upload(path, file);
                if (u.error) say('Gagal mengunggah: ' + u.error.message); else { const d = await db.from('hasil_kerja').insert({ pesanan_id: r.id, nama_file: file.name, path }); if (d.error) say('Berkas terunggah tetapi gagal dicatat: ' + d.error.message); else f('file').value = ''; }
                up.disabled = false; up.textContent = 'Unggah'; muat();
            };
            if (!adm) muat(); // admin hanya mengurus tagihan; percakapan & berkas hasil ada di sisi karyawan/klien
        }

        /* ---------- penangan klik untuk fitur tambahan ---------- */
        document.addEventListener('click', async e => {
            const t = e.target; if (!t.closest) return;
            const bell = t.closest('header .bell'); if (bell) { await muatNotif(); return bukaNotif(); }
            const add = t.closest('[data-add]');
            if (add) { const a = add.dataset.add; if (a === 'add-user') return modalAkun(); if (a === 'add-layanan') return modalLayanan(); if (a === 'add-koleksi') return modalKoleksi(); if (a === 'print') return window.print(); }
            const q = (sel) => t.closest(sel);
            let el;
            if ((el = q('[data-profil]'))) { e.preventDefault(); return modalProfil(el.dataset.profil); }
            if ((el = q('[data-layanan]'))) { e.preventDefault(); return modalLayanan(el.dataset.layanan); }
            if ((el = q('[data-layanan-add]'))) { e.preventDefault(); return modalLayanan(null, el.dataset.layananAdd); }
            if ((el = q('[data-layanan-del]'))) { e.preventDefault(); if (!confirm('Hapus layanan ini dari katalog? Pesanan lama tetap ada.')) return; const r = await db.from('layanan').delete().eq('id', el.dataset.layananDel); if (r.error) alert('Gagal menghapus: ' + r.error.message); return segarkan(); }
            if ((el = q('[data-koleksi]'))) { e.preventDefault(); return modalKoleksi(el.dataset.koleksi); }
            if ((el = q('[data-koleksi-del]'))) { e.preventDefault(); if (!confirm('Hapus berkas ini dari koleksi?')) return; const r = await db.from('koleksi').delete().eq('id', el.dataset.koleksiDel); if (r.error) alert('Gagal menghapus: ' + r.error.message); return segarkan(); }
            if ((el = q('[data-bayar-manual]'))) { e.preventDefault(); const w = el.closest('[data-bayar-wrap]'); if (w) w.innerHTML = `<select data-bayar="${el.dataset.bayarManual}"><option value="belum"${el.dataset.val === 'lunas' ? '' : ' selected'}>Belum Dibayar</option><option value="lunas"${el.dataset.val === 'lunas' ? ' selected' : ''}>Lunas</option></select>`; return; }
            if ((el = q('[data-dana]'))) { e.preventDefault(); return modalDana(el.dataset.dana, el.dataset.jenis); }
            if ((el = q('[data-konfirmasi]'))) {
                e.preventDefault();
                if (!confirm('Konfirmasi pesanan ini? Pembayaran sudah lunas dan tugas akan otomatis dikirim ke Bursa Tugas karyawan.')) return;
                el.disabled = true;
                const r = await db.from('pesanan').update({ dikonfirmasi: true }).eq('id', el.dataset.konfirmasi).select('id');
                if (r.error) { alert('Gagal konfirmasi: ' + r.error.message); el.disabled = false; return; }
                if (!(r.data && r.data.length)) { alert('Konfirmasi tidak tersimpan. Pastikan SQL alur pembayaran sudah dijalankan.'); el.disabled = false; return; }
                return segarkan();
            }
            if ((el = q('[data-detail]'))) { e.preventDefault(); return modalPesanan(el.dataset.detail); }
        });
        setInterval(() => { if (AUTH && !document.hidden) muatNotif(); }, 15000);

        /* ===== AKTIFKAN FITUR: komplain, pembayaran, mitra, jadwal, profil ===== */
        const SQL2 = 'Jalankan <b>eduservice-aktifkan.sql</b> di SQL Editor Supabase, lalu muat ulang halaman.';
        const need = (n, e) => `<p style="margin-top:16px;font-size:13px;color:#6b6f7e">Tabel <b>${n}</b> belum tersedia (${esc(e)}). ${SQL2}</p>`;
        const fld = (l, h) => `<label style="display:block;margin:10px 0 4px;font-size:12.5px;font-weight:600">${l}</label>${h}`;
        const inp = 'style="width:100%;padding:10px;border:1px solid #d9d8e4;border-radius:10px;font:inherit"';
        const foot = `<p class="err" data-err style="display:none"></p><div style="display:flex;gap:8px;margin-top:14px"><button type="button" class="du-btn pri" data-save>Simpan</button></div>`;
        function simpanModal(m, close, fn) {
            m.querySelector('[data-save]').onclick = async e => {
                const er = m.querySelector('[data-err]'); e.target.disabled = true;
                const { error } = await fn(q => m.querySelector(q));
                if (error) { er.textContent = 'Gagal menyimpan: ' + error.message; er.style.display = 'block'; e.target.disabled = false; return; }
                close(); segarkan();
            };
        }
        const addAfter = (fn, extra) => { const o = LIVE[fn]; LIVE[fn] = async function () { await o.apply(this, arguments); const b = liveBox(); if (b) await extra(b); }; };

        /* Komplain: tiket nyata */
        addAfter('komplain', async box => {
            const t = await db.from('tiket').select('*').order('dibuat', { ascending: false });
            if (!liveBox()) return;
            if (t.error) return box.insertAdjacentHTML('beforeend', need('tiket', t.error.message));
            const rows = (t.data || []).map(k => { const r = D.L.find(x => String(x.id) === String(k.pesanan_id)); return [`<b>#TK-${String(k.id).padStart(3, '0')}</b><br><small>${tgl(k.dibuat)}</small>`, r ? `<b>${kodeOrd(r)}</b><br><small>${namaKlien(r)}</small>` : '-', `<b>${esc(k.judul || k.kategori)}</b><br><small>${esc(k.kategori || '')} · ${esc(cut(k.deskripsi || '', 80))}</small>`, k.status === 'terbuka' ? '<span class="pill p-org">Terbuka</span>' : chip(k.status === 'selesai' ? 'Selesai' : 'Ditolak', 'ok'), k.status === 'terbuka' ? `<a class="act primary" href="#" data-kp="${k.id}">Putuskan</a>` : esc(cut(k.keputusan || '', 50))]; });
            box.insertAdjacentHTML('beforeend', panel('Tiket Komplain & Sengketa', 'Dicatat di database; klien juga bisa mengajukan lewat tabel tiket.', `<button type="button" class="du-btn pri" data-kp-new>Catat Komplain</button>` + lc(['Tiket', 'Pesanan', 'Kategori & Deskripsi', 'Status', 'Keputusan'], rows)));
            D.TK = t.data;
        });
        function modalKomplainBaru() {
            if (!D || !D.L || !D.L.length) return alert('Belum ada pesanan untuk dikaitkan dengan komplain.');
            const { m, close } = dialog(`<div class="lo-head"><div><h2>Catat Komplain</h2></div></div>` + fld('Pesanan', `<select data-f="p" ${inp}>${D.L.map(r => `<option value="${r.id}">${kodeOrd(r)} · ${esc(cut(r.judul || r.layanan, 40))}</option>`).join('')}</select>`) + fld('Kategori', `<select data-f="k" ${inp}><option>Keterlambatan</option><option>Revisi</option><option>Pembayaran</option><option>Kualitas hasil</option></select>`) + fld('Deskripsi', `<textarea data-f="d" rows="3" ${inp}></textarea>`) + foot);
            simpanModal(m, close, f => db.from('tiket').insert({ pesanan_id: Number(f('[data-f=p]').value) || f('[data-f=p]').value, kategori: f('[data-f=k]').value, judul: f('[data-f=k]').value + ' (dicatat admin)', deskripsi: f('[data-f=d]').value.trim(), prioritas: 'sedang' }));
        }
        function modalPutus(id) {
            const { m, close } = dialog(`<div class="lo-head"><div><h2>Putuskan Komplain #TK-${String(id).padStart(3, '0')}</h2></div></div>` + fld('Keputusan', `<select data-f="s" ${inp}><option value="selesai">Diselesaikan</option><option value="ditolak">Ditolak</option></select>`) + fld('Catatan keputusan', `<textarea data-f="n" rows="3" ${inp}></textarea>`) + foot);
            simpanModal(m, close, f => db.from('tiket').update({ status: f('[data-f=s]').value, keputusan: f('[data-f=n]').value.trim(), diputus: new Date().toISOString() }).eq('id', id));
        }

        /* Mitra: komisi dinamis, klik, pencairan */
        const _mt = LIVE.mitra;
        LIVE.mitra = async function () {
            const s = await db.from('pengaturan_admin').select('nilai').eq('kunci', 'komisi_mitra').maybeSingle();
            if (s.data && s.data.nilai) KOMISI_MITRA = Number(s.data.nilai) / 100;
            await _mt.apply(this, arguments);
            const box = liveBox(); if (!box) return;
            const [k, c, rf, wq] = await Promise.all([db.from('klik_referral').select('kode'), db.from('pencairan_komisi').select('*'), db.from('pesanan').select('id,referral_kode,harga,status,status_bayar'), db.from('mitra_withdrawals').select('user_id,mitra_id,influencer_id,id,amount,status')]);
            if (!liveBox()) return;
            if (k.error || c.error) return box.insertAdjacentHTML('beforeend', need('klik_referral / pencairan_komisi', (k.error || c.error).message));
            const mit = D.U.filter(x => x.peran === 'influencer'), R = (rf.data || []).filter(r => r.referral_kode);
            D.mit = mit; D.cair = c.data || [];
            const rows = mit.map(x => {
                const kd = String(x.kode || '').toLowerCase(), kl = (k.data || []).filter(z => String(z.kode).toLowerCase() === kd).length, a = R.filter(r => String(r.referral_kode).toLowerCase() === kd), om = jumlah(a.filter(lunas)), kom = Math.round(om * KOMISI_MITRA), dc = D.cair.filter(z => z.mitra_id === x.id).reduce((t, z) => t + Number(z.jumlah), 0) + ((wq && wq.data) || []).filter(z => String(mpOwn(z)) === String(x.id) && z.status === WD_OK).reduce((t, z) => t + (Number(z.amount) || 0), 0);
                return [`<b>${esc(x.nama || '-')}</b><br><small>${esc(x.kode || 'tanpa kode')}</small>`, kl, a.length + (kl ? ` <small>(${(a.length / kl * 100).toFixed(1)}%)</small>` : ''), rp(kom), rp(dc), `<b>${rp(Math.max(0, kom - dc))}</b>`, `<a class="act primary" href="#" data-cair="${x.id}" data-sisa="${Math.max(0, kom - dc)}">Catat Pencairan</a>`];
            });
            box.insertAdjacentHTML('beforeend', panel('Klik, Konversi & Pencairan Komisi', `Komisi ${Math.round(KOMISI_MITRA * 100)}% dari omzet lunas.`, `<div style="display:flex;gap:8px;align-items:center;margin-bottom:12px"><input data-komisi type="number" min="0" max="100" value="${Math.round(KOMISI_MITRA * 100)}" style="width:90px;padding:8px;border:1px solid #d9d8e4;border-radius:10px"><button type="button" class="du-btn" data-komisi-save>Ubah Komisi (%)</button></div>` + lc(['Mitra', 'Klik', 'Order (Konversi)', 'Komisi', 'Dicairkan', 'Sisa', 'Aksi'], rows)));
        };
        function modalCair(id, sisa) {
            const { m, close } = dialog(`<div class="lo-head"><div><h2>Catat Pencairan Komisi</h2></div></div>` + fld('Jumlah (Rp)', `<input data-f="j" type="number" min="1" value="${sisa}" ${inp}>`) + fld('Catatan', `<input data-f="c" ${inp}>`) + foot);
            simpanModal(m, close, f => db.from('pencairan_komisi').insert({ mitra_id: id, jumlah: Number(f('[data-f=j]').value), catatan: f('[data-f=c]').value.trim() || null }));
        }

        /* Mitra: akses dashboard influencer (data dari aplikasi influencer: tabel mitra_*) */
        const SQL_MITRA = `do $$ declare t text; begin
  foreach t in array array['mitra_profiles','mitra_transactions','mitra_withdrawals','mitra_referral_links','mitra_payout_channels','kupon_komisi'] loop
    if exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = t and c.relkind in ('r','p')) then
      execute format('drop policy if exists "admin baca" on public.%I', t);
      execute format('create policy "admin baca" on public.%I for select using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.peran = ''admin''))', t);
    end if;
  end loop;
end $$;
drop policy if exists "admin ubah penarikan" on public.mitra_withdrawals;
create policy "admin ubah penarikan" on public.mitra_withdrawals for update
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.peran = 'admin'))
  with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.peran = 'admin'));
create table if not exists public.mitra_aktif (user_id uuid primary key references auth.users(id) on delete cascade, terakhir timestamptz not null default now());
alter table public.mitra_aktif enable row level security;
create or replace function public.mitra_ping() returns void language sql security definer set search_path = public as $f$ insert into public.mitra_aktif(user_id, terakhir) values (auth.uid(), now()) on conflict (user_id) do update set terakhir = now(); $f$;
create or replace function public.mitra_offline() returns void language sql security definer set search_path = public as $f$ update public.mitra_aktif set terakhir = now() - interval '10 minutes' where user_id = auth.uid(); $f$;
create or replace function public.mitra_daftar_aktif() returns table(id uuid, aktif boolean) language sql security definer set search_path = public as $f$ select m.user_id, (m.terakhir > now() - interval '15 seconds') from public.mitra_aktif m where exists (select 1 from public.profiles p where p.id = auth.uid() and p.peran = 'admin'); $f$;
grant execute on function public.mitra_ping() to authenticated;
grant execute on function public.mitra_offline() to authenticated;
grant execute on function public.mitra_daftar_aktif() to authenticated;`;
        const WD_OK = 'Sukses Selesai';
        const mpOwn = r => r.user_id || r.mitra_id || r.influencer_id || r.id;
        const mpSosmed = s => (Array.isArray(s) ? s : []).map(x => typeof x === 'string' ? x : [x.platform || x.name || x.type, x.handle || x.username || x.url].filter(Boolean).join(': ')).filter(Boolean).join(', ') || '-';
        const _mt2 = LIVE.mitra;
        LIVE.mitra = async function () {
            await _mt2.apply(this, arguments);
            const box = liveBox(); if (!box) return;
            const q = t => db.from(t).select('*');
            const [pf, tx, wd, rl, ch, kk] = await Promise.all([q('mitra_profiles'), q('mitra_transactions'), q('mitra_withdrawals').order('created_at', { ascending: false }), q('mitra_referral_links'), q('mitra_payout_channels'), q('kupon_komisi')]);
            if (!liveBox()) return;
            const err = [['mitra_profiles', pf], ['mitra_transactions', tx], ['mitra_withdrawals', wd], ['mitra_referral_links', rl], ['mitra_payout_channels', ch]].find(x => x[1].error);
            if (err) return box.insertAdjacentHTML('beforeend', panel('Akses Dashboard Influencer', 'Data akun influencer dari aplikasi mitra.', `<p style="font-size:13px;color:#6b6f7e">Tabel <b>${err[0]}</b> belum bisa dibaca (${esc(err[1].error.message)}). Jalankan SQL di bawah pada SQL Editor Supabase, lalu muat ulang halaman.</p><pre style="white-space:pre-wrap;font-size:12px;background:#f4f4fa;padding:12px;border-radius:10px;margin-top:10px">${esc(SQL_MITRA)}</pre>`));
            const P = pf.data || [], TX = tx.data || [], WD = wd.data || [], RL = rl.data || [], CH = ch.data || [], KK = kk.error ? [] : (kk.data || []);
            D.mp = { P, TX, WD, RL, CH, KK };
            const nm = {}; (D.U || []).forEach(u => { nm[u.id] = u; });
            const ids = [...new Set((D.U || []).filter(u => u.peran === 'influencer').map(u => u.id))]; // hanya akun berperan Influencer, klien tidak ikut
            const by = (A, id) => A.filter(r => String(mpOwn(r)) === String(id));
            const rows = ids.map(id => {
                const p = P.find(x => x.id === id), u = nm[id] || {}, t = by(TX, id).concat(by(KK, id)), done = t.filter(x => x.status === 'done'), kom = done.reduce((s, x) => s + (Number(x.commission ?? x.komisi) || 0), 0);
                const l = by(RL, id), kl = l.reduce((s, x) => s + (Number(x.clicks) || 0), 0), kv = l.reduce((s, x) => s + (Number(x.conversions) || 0), 0);
                const w = by(WD, id), pend = w.filter(x => x.status !== WD_OK);
                return [`<b>${esc((p && p.full_name) || u.nama || '-')}</b><br><small>${esc((p && (p.email || p.username)) || u.kode || '')}</small>`,
                p ? `${esc(p.tier || '-')}<br><small>${p.commission_rate != null ? esc(p.commission_rate) + '%' : '-'}</small>` : '<span class="pill p-org">Belum membuka dashboard</span>',
                done.length, rp(kom), rp(w.filter(x => x.status === WD_OK).reduce((s, x) => s + (Number(x.amount) || 0), 0)), rp(Math.max(0, kom - w.reduce((s, x) => s + (Number(x.amount) || 0), 0))), `${kl} klik · ${kv} konversi`,
                pend.length ? chip(pend.length + ' menunggu · ' + rp(pend.reduce((s, x) => s + (Number(x.amount) || 0), 0)), 'warn') : (w.length ? chip(w.length + ' selesai', 'ok') : '-'),
                `<a class="act primary" href="#" data-mp-detail="${esc(id)}">Lihat Detail</a>`];
            });
            box.insertAdjacentHTML('beforeend', panel('Dashboard Influencer (Akses Admin)', 'Profil, tier, transaksi, link referral, dan penarikan setiap influencer sesuai yang mereka lihat di aplikasi mitra.', lc(['Influencer', 'Tier / Komisi', 'Transaksi Selesai', 'Total Komisi', 'Komisi Dicairkan', 'Saldo Tersisa', 'Link Referral', 'Penarikan', 'Aksi'], rows))
                + (P.length || !ids.length ? '' : `<p style="font-size:13px;color:#6b6f7e">Data dashboard kosong. Jika influencer sudah punya data, kemungkinan akses admin belum diberikan. Jalankan SQL ini di Supabase:</p><pre style="white-space:pre-wrap;font-size:12px;background:#f4f4fa;padding:12px;border-radius:10px;margin:8px 0 24px">${esc(SQL_MITRA)}</pre>`));
            const nama = id => (P.find(x => x.id === id) || {}).full_name || (nm[id] || {}).nama || '-';
            box.insertAdjacentHTML('beforeend', panel('Penarikan Komisi Influencer', 'Permintaan penarikan dari aplikasi mitra. Transfer ke rekening dilakukan di luar halaman ini, lalu tandai selesai.', lc(['Kode', 'Influencer', 'Saluran / Rekening', 'Nominal', 'Biaya', 'Waktu', 'Status', 'Aksi'], WD.map(x => [`<b>#${esc(x.code || x.id)}</b>`, esc(nama(mpOwn(x))), `${esc(x.channel || '-')}<br><small>${esc(x.account_mask || '')}</small>`, rp(x.amount), rp(x.fee), tgl(x.created_at), x.status === WD_OK ? chip(WD_OK, 'ok') : chip(esc(x.status || 'Diproses'), 'warn'), x.status === WD_OK ? '-' : `<a class="act primary" href="#" data-mp-wd="${esc(x.id != null ? x.id : x.code)}" data-by="${x.id != null ? 'id' : 'code'}">Tandai Selesai</a>`]))));
        };
        document.addEventListener('click', async e => {
            const t = e.target; if (!t.closest) return; let el;
            if ((el = t.closest('[data-mp-wd]'))) {
                e.preventDefault(); if (!confirm('Tandai penarikan ini sudah ditransfer (Sukses Selesai)?')) return;
                const r = await db.from('mitra_withdrawals').update({ status: WD_OK }).eq(el.dataset.by, el.dataset.mpWd).select();
                if (r.error) return alert('Gagal memperbarui: ' + r.error.message);
                if (!(r.data || []).length) return alert('Tidak ada baris yang berubah. Jalankan SQL akses admin (policy "admin ubah penarikan") di Supabase.');
                return segarkan();
            }
            if ((el = t.closest('[data-mp-detail]'))) {
                e.preventDefault(); const id = el.dataset.mpDetail, M = D.mp; if (!M) return;
                const p = M.P.find(x => x.id === id) || {}, u = (D.U || []).find(x => x.id === id) || {}, by = A => A.filter(r => String(mpOwn(r)) === String(id));
                const kv = (a, b) => `<div style="display:flex;justify-content:space-between;gap:16px;padding:8px 0;border-bottom:1px solid #eceaf4;font-size:13.5px"><span style="color:#6b6f7e">${a}</span><b style="text-align:right">${b}</b></div>`;
                const tt = by(M.TX).concat(by(M.KK)).sort((a, b) => new Date(b.created_at || b.dibuat) - new Date(a.created_at || a.dibuat)).slice(0, 8), ww = by(M.WD).slice(0, 8);
                dialog(`<div class="lo-head"><div><h2>${esc(p.full_name || u.nama || '-')}</h2><p>${esc(p.email || '')}${p.username ? ' · @' + esc(p.username) : ''}</p></div></div>`
                    + kv('Tier', esc(p.tier || '-')) + kv('Komisi terdaftar', p.commission_rate != null ? esc(p.commission_rate) + '%' : '-') + kv('Kode referral', esc(u.kode || '-')) + kv('Komisi dicairkan', rp(by(M.WD).filter(x => x.status === WD_OK).reduce((s, x) => s + (Number(x.amount) || 0), 0))) + kv('No. WhatsApp', esc(p.phone || u.no_hp || '-')) + kv('Sosial media', esc(mpSosmed(p.socials))) + kv('Bio', esc(p.bio || '-'))
                    + `<h3 style="margin:16px 0 4px;font-size:14px">Rekening Penarikan</h3>` + (by(M.CH).map(c => kv(esc(c.name), esc(c.account_no) + ' · ' + esc(c.holder || ''))).join('') || '<p style="font-size:13px;color:#6b6f7e">Belum ada rekening.</p>')
                    + `<h3 style="margin:16px 0 4px;font-size:14px">Link Referral</h3>` + (by(M.RL).map(r => kv(esc(r.label || r.src), (Number(r.clicks) || 0) + ' klik · ' + (Number(r.conversions) || 0) + ' konversi · ' + rp(r.revenue))).join('') || '<p style="font-size:13px;color:#6b6f7e">Belum ada link.</p>')
                    + `<h3 style="margin:16px 0 4px;font-size:14px">Transaksi Terbaru</h3>` + (tt.map(r => kv(esc(r.order_code || ('Pesanan #' + r.pesanan_id)) + '<br><small>' + tgl(r.created_at || r.dibuat) + '</small>', rp(r.commission ?? r.komisi) + '<br><small>' + esc(r.status || '') + '</small>')).join('') || '<p style="font-size:13px;color:#6b6f7e">Belum ada transaksi.</p>')
                    + `<h3 style="margin:16px 0 4px;font-size:14px">Penarikan Terbaru</h3>` + (ww.map(r => kv('#' + esc(r.code || r.id) + '<br><small>' + tgl(r.created_at) + '</small>', rp(r.amount) + '<br><small>' + esc(r.status || '') + '</small>')).join('') || '<p style="font-size:13px;color:#6b6f7e">Belum ada penarikan.</p>')
                    + dlgBtns(), true);
            }
        });

        /* Jadwal shift & profil karyawan */
        addAfter('staff-jadwal', async box => {
            const adm = AUTH.prof && AUTH.prof.peran === 'admin', now = new Date(), p2 = n => String(n).padStart(2, '0'), d0 = `${now.getFullYear()}-${p2(now.getMonth() + 1)}-${p2(now.getDate())}`; // tanggal lokal (WIB), bukan UTC
            let q = db.from('shift_karyawan').select('*').gte('tanggal', d0).order('tanggal').limit(30); if (!adm) q = q.eq('karyawan_id', AUTH.user.id);
            const [s, st] = await Promise.all([q, adm ? db.from('profiles').select('id,nama').eq('peran', 'karyawan') : { data: [] }]);
            if (!liveBox()) return;
            if (s.error) return box.insertAdjacentHTML('beforeend', need('shift_karyawan', s.error.message));
            D.stf = st.data || [];
            const nm = id => (D.stf.find(x => x.id === id) || {}).nama || 'Saya';
            box.insertAdjacentHTML('beforeend', panel('Jadwal Shift', 'Shift yang akan datang.', (adm ? `<button type="button" class="du-btn pri" data-shift-add>Tambah Shift</button>` : '') + ((s.data || []).length ? `<ul style="margin-top:10px;padding-left:18px">${s.data.map(x => `<li>${x.tanggal ? new Date(String(x.tanggal).slice(0, 10) + 'T00:00:00').toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : '-'} ·${String(x.mulai || '').slice(0, 5)}–${String(x.selesai || '').slice(0, 5)}${adm ? ' · ' + esc(nm(x.karyawan_id)) : ''}${x.catatan ? ' · ' + esc(x.catatan) : ''}</li>`).join('')}</ul>` : '<p style="margin-top:10px;color:#6b6f7e">Belum ada shift terjadwal.</p>')));
        });
        function modalShift() {
            const { m, close } = dialog(`<div class="lo-head"><div><h2>Tambah Shift</h2></div></div>` + fld('Karyawan', `<select data-f="k" ${inp}>${D.stf.map(x => `<option value="${x.id}">${esc(x.nama || x.id)}</option>`).join('')}</select>`) + fld('Tanggal', `<input data-f="t" type="date" ${inp}>`) + fld('Mulai', `<input data-f="a" type="time" value="08:00" ${inp}>`) + fld('Selesai', `<input data-f="b" type="time" value="16:00" ${inp}>`) + fld('Catatan', `<input data-f="c" ${inp}>`) + foot);
            simpanModal(m, close, f => db.from('shift_karyawan').insert({ karyawan_id: f('[data-f=k]').value, tanggal: f('[data-f=t]').value, mulai: f('[data-f=a]').value, selesai: f('[data-f=b]').value, catatan: f('[data-f=c]').value.trim() || null }));
        }
        addAfter('staff-profil', async box => box.insertAdjacentHTML('beforeend', `<button type="button" class="du-btn pri" style="margin-top:14px" data-profil-edit>Ubah Profil</button>`));
        function modalUbahProfil() {
            const p = AUTH.prof || {}, { m, close } = dialog(`<div class="lo-head"><div><h2>Ubah Profil</h2></div></div>` + fld('Nama', `<input data-f="n" value="${esc(p.nama || '')}" ${inp}>`) + fld('Nomor HP', `<input data-f="h" value="${esc(p.no_hp || '')}" ${inp}>`) + foot);
            simpanModal(m, close, async f => { const n = f('[data-f=n]').value.trim(), h = f('[data-f=h]').value.trim(); const r = await db.rpc('ubah_profil', { p_nama: n, p_hp: h }); if (!r.error) { p.nama = n; p.no_hp = h; } return r; });
        }

        document.addEventListener('click', async e => {
            const t = e.target; if (!t.closest) return; let el;
            if ((el = t.closest('[data-kp]'))) { e.preventDefault(); return modalPutus(el.dataset.kp); }
            if (t.closest('[data-kp-new]')) return modalKomplainBaru();
            if ((el = t.closest('[data-cair]'))) { e.preventDefault(); return modalCair(el.dataset.cair, el.dataset.sisa); }
            if (t.closest('[data-shift-add]')) return modalShift();
            if (t.closest('[data-profil-edit]')) return modalUbahProfil();
            if (t.closest('[data-komisi-save]')) { const v = Number(document.querySelector('[data-komisi]').value); if (!(v >= 0 && v <= 100)) return alert('Isi 0–100'); const r = await db.from('pengaturan_admin').upsert({ kunci: 'komisi_mitra', nilai: String(v) }); if (r.error) return alert('Gagal menyimpan: ' + r.error.message); return segarkan(); }
        });

        /* ===== KEUANGAN LANJUTAN: honor, voucher, rekening, revisi ===== */
        const lc = (c, r) => listCard(c, r, r.length + ' data');
        const KD = { K: [], O: [], U: {}, A: [], R: [] };
        const nmU = id => KD.U[id] || '-';
        const opt = (a, l) => a.map(x => `<option value="${x.id}">${esc(l(x))}</option>`).join('');
        const selOrd = () => `<select data-f="pesanan_id" ${inp}>${opt(KD.O, x => '#' + x.id + ' ' + (x.judul || x.layanan || ''))}</select>`;
        const now = () => new Date().toISOString();
        const KEU = [
            {
                t: 'honor_karyawan', h: 'Honor Karyawan', s: 'Catat honor per karyawan. Transfer dilakukan manual, lalu tandai dibayar.', req: ['karyawan_id', 'jumlah'],
                cols: ['Karyawan', 'Pesanan', 'Jumlah', 'Status'],
                row: x => [esc(nmU(x.karyawan_id)), x.pesanan_id ? '#' + x.pesanan_id : '-', rp(x.jumlah), x.status === 'dibayar' ? chip('Dibayar', 'ok') : chip('Belum dibayar', 'warn')],
                form: [['Karyawan', () => `<select data-f="karyawan_id" ${inp}>${opt(KD.K, x => x.nama || x.id)}</select>`], ['Pesanan (opsional)', () => `<select data-f="pesanan_id" ${inp}><option value="">-</option>${opt(KD.O, x => '#' + x.id + ' ' + (x.judul || x.layanan || ''))}</select>`], ['Jumlah (Rp)', () => `<input data-f="jumlah" type="number" min="1" ${inp}>`]],
                act: x => x.status === 'dibayar' ? null : ['Tandai Dibayar', { status: 'dibayar', dibayar: now() }]
            },
            {
                t: 'voucher_promo', h: 'Voucher Promo', s: 'Kode promo beserta kuota dan masa berlaku.', req: ['kode', 'nilai'],
                cols: ['Kode', 'Potongan', 'Pemakaian', 'Berlaku s/d', 'Status'],
                row: x => [`<b>${esc(x.kode)}</b>`, x.tipe === 'persen' ? x.nilai + '%' : rp(x.nilai), (x.terpakai || 0) + (x.kuota ? ' / ' + x.kuota : ''), x.berlaku_sampai ? tgl(x.berlaku_sampai) : '-', x.aktif ? chip('Aktif', 'ok') : chip('Nonaktif', 'bad')],
                form: [['Kode', () => `<input data-f="kode" ${inp}>`], ['Jenis potongan', () => `<select data-f="tipe" ${inp}><option value="persen">Persen (%)</option><option value="nominal">Nominal (Rp)</option></select>`], ['Nilai', () => `<input data-f="nilai" type="number" min="1" ${inp}>`], ['Kuota (opsional)', () => `<input data-f="kuota" type="number" min="1" ${inp}>`], ['Berlaku sampai (opsional)', () => `<input data-f="berlaku_sampai" type="date" ${inp}>`]],
                act: x => [x.aktif ? 'Nonaktifkan' : 'Aktifkan', { aktif: !x.aktif }]
            },
            {
                t: 'rekening_bank', h: 'Rekening Bank', s: 'Rekening platform, karyawan, dan mitra untuk pembayaran manual.', req: ['bank', 'no_rekening', 'atas_nama'],
                cols: ['Tipe', 'Bank', 'No. Rekening', 'Atas Nama', 'Status'],
                row: x => [esc(x.tipe) + (x.pemilik_id ? '<br><small>' + esc(nmU(x.pemilik_id)) + '</small>' : ''), esc(x.bank), esc(x.no_rekening), esc(x.atas_nama), x.aktif ? chip('Aktif', 'ok') : chip('Nonaktif', 'bad')],
                form: [['Tipe', () => `<select data-f="tipe" ${inp}><option value="platform">Platform</option><option value="karyawan">Karyawan</option><option value="mitra">Mitra</option></select>`], ['Pemilik (opsional)', () => `<select data-f="pemilik_id" ${inp}><option value="">-</option>${opt(KD.A, x => x.nama || x.id)}</select>`], ['Bank', () => `<input data-f="bank" ${inp}>`], ['No. Rekening', () => `<input data-f="no_rekening" ${inp}>`], ['Atas Nama', () => `<input data-f="atas_nama" ${inp}>`]],
                act: x => [x.aktif ? 'Nonaktifkan' : 'Aktifkan', { aktif: !x.aktif }]
            },
            {
                t: 'revisi_pesanan', h: 'Revisi Pesanan', s: 'Permintaan revisi per pesanan beserta batas waktunya.', req: ['pesanan_id', 'catatan'],
                cols: ['Pesanan', 'Catatan', 'Batas', 'Status'],
                row: x => ['#' + x.pesanan_id, esc(cut(x.catatan || '', 80)), x.batas ? tgl(x.batas) : '-', x.status === 'selesai' ? chip('Selesai', 'ok') : chip('Diminta', 'warn')],
                form: [['Pesanan', selOrd], ['Catatan revisi', () => `<input data-f="catatan" ${inp}>`], ['Batas (opsional)', () => `<input data-f="batas" type="date" ${inp}>`]],
                act: x => x.status === 'selesai' ? null : ['Tandai Selesai', { status: 'selesai', selesai: now() }]
            }
        ];
        LIVE.keuangan = async function () {
            const box = liveBox(); if (!box) return;
            const [u, o, ...r] = await Promise.all([db.from('profiles').select('id,nama,peran'), db.from('pesanan').select('id,judul,layanan').order('id', { ascending: false }).limit(200), ...KEU.map(s => db.from(s.t).select('*').order('id', { ascending: false }))]);
            if (!liveBox()) return;
            const bad = r.findIndex(x => x.error);
            if (bad >= 0) return box.innerHTML = need(KEU[bad].t, r[bad].error.message);
            KD.A = u.data || []; KD.U = Object.fromEntries(KD.A.map(x => [x.id, x.nama || x.id])); KD.K = KD.A.filter(x => x.peran === 'karyawan'); KD.O = o.data || []; KD.R = r.map(x => x.data || []);
            box.innerHTML = KEU.map((s, i) => panel(s.h, s.s, `<button type="button" class="du-btn pri" data-k-add="${i}">Tambah</button>` + lc([...s.cols, 'Aksi'], KD.R[i].map(x => { const a = s.act(x); return [...s.row(x), (a ? `<a class="act primary" href="#" data-k-act="${i}:${x.id}">${a[0]}</a> ` : '') + `<a class="act" href="#" data-k-del="${i}:${x.id}">Hapus</a>`]; })))).join('');
        };
        document.addEventListener('click', async e => {
            const t = e.target.closest && e.target.closest('[data-k-add],[data-k-act],[data-k-del]'); if (!t) return; e.preventDefault();
            if (t.dataset.kAdd !== undefined) {
                const s = KEU[+t.dataset.kAdd], { m, close } = dialog(`<div class="lo-head"><div><h2>Tambah ${s.h}</h2></div></div>` + s.form.map(f => fld(f[0], f[1]())).join('') + foot);
                return simpanModal(m, close, async () => {
                    const o = {}; m.querySelectorAll('[data-f]').forEach(el => { let v = el.value.trim(); if (el.dataset.f === 'kode') v = v.toUpperCase(); o[el.dataset.f] = v === '' ? null : el.type === 'number' ? Number(v) : v; });
                    if (s.req.some(k => o[k] == null)) return { error: { message: 'Lengkapi semua isian wajib.' } };
                    return db.from(s.t).insert(o);
                });
            }
            const [i, id] = (t.dataset.kAct || t.dataset.kDel).split(':'), s = KEU[+i], x = KD.R[+i].find(z => String(z.id) === id); if (!x) return;
            if (t.dataset.kAct !== undefined) { const r = await db.from(s.t).update(s.act(x)[1]).eq('id', x.id); if (r.error) return alert('Gagal: ' + r.error.message); }
            else { if (!confirm('Hapus data ini?')) return; const r = await db.from(s.t).delete().eq('id', x.id); if (r.error) return alert('Gagal: ' + r.error.message); }
            segarkan();
        });

        /* ===== Pesanan: nomor WA klien & hasil kerja karyawan ===== */
        let HK = {}, HKERR = '', AWALREV = {}; // AWALREV: waktu permintaan revisi pertama per pesanan
        const waNo = h => { let d = String(h || '').replace(/\D/g, ''); if (!d) return ''; if (d.startsWith('0')) d = '62' + d.slice(1); else if (d.startsWith('8')) d = '62' + d; return d; };
        function klienCell(r) {
            const k = r.klien || {}, no = waNo(k.no_hp);
            return `<div class="ps-kl"><b>${esc(k.nama || '-')}</b>` + (no ? `<div><a href="https://wa.me/${no}" target="_blank" rel="noopener noreferrer" style="color:#0a7a5a;font-weight:600;text-decoration:none">${esc(k.no_hp)}</a></div>` : '<div style="color:#9a9eac;font-size:12px">No. WA belum diisi</div>') + '</div>';
        }
        function hasilCell(r) { return revNote(r) + hasilCell0(r); }
        function hasilCell0(r) {
            if (HKERR) return `<div class="ps-file" style="color:#9a9eac">Hasil kerja: ${HKERR}</div>`;
            let f = HK[r.id] || [];
            // Cadangan: kalau ada revisi tetapi waktunya tidak terbaca, tampilkan hanya berkas hasil paling awal
            if (AWALREV[r.id] === undefined && f.length > 1 && /\[Revisi ke-\d+\]/.test(String(r.catatan || ''))) f = [f[f.length - 1]];
            if (!f.length) return '<div class="ps-file" style="color:#9a9eac">Belum ada hasil dari karyawan</div>';
            const ic = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg>';
            const dl = x => x.url + (x.url.includes('?') ? '&' : '?') + 'download=' + encodeURIComponent(x.nama);
            return f.map(x => `<div class="ps-file" style="flex-wrap:wrap">${ic}<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer" style="color:var(--primary);font-weight:600;text-decoration:none" title="Klik untuk melihat">${esc(x.nama)}</a><a href="${esc(dl(x))}" download="${esc(x.nama)}" style="color:#0a7a5a;font-weight:600;text-decoration:none;margin-left:6px">Unduh</a></div>`).join('');
        }
        let FK = {};
        const fileKlien = r => {
            const f = FK[r.id]; if (!f) return '';
            const dl = f.url + (f.url.includes('?') ? '&' : '?') + 'download=' + encodeURIComponent(f.nama);
            const aksi = `<a href="${esc(f.url)}" target="_blank" rel="noopener noreferrer" style="color:var(--primary);font-weight:600;text-decoration:none">Buka</a><a href="${esc(dl)}" download="${esc(f.nama)}" style="color:#0a7a5a;font-weight:600;text-decoration:none;margin-left:8px">Unduh</a>`;
            if (/\.(jpe?g|png|gif|webp|bmp|avif)$/i.test(f.nama)) return `<div style="margin:4px 0 6px"><a href="${esc(f.url)}" target="_blank" rel="noopener noreferrer"><img src="${esc(f.url)}" alt="${esc(f.nama)}" loading="lazy" style="display:block;max-width:100%;max-height:170px;border-radius:8px;border:1px solid #e5e7eb;object-fit:contain;background:#f6f5fd"></a><div class="ps-file" style="margin-top:3px"><span style="word-break:break-all">${esc(f.nama)}</span>${aksi}</div></div>`;
            return `<div class="ps-file" style="flex-wrap:wrap;margin:4px 0 6px"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg><b style="font-size:12.5px;font-weight:600;color:var(--ink);margin:0;display:inline;word-break:break-all">${esc(f.nama)}</b>${aksi}</div>`;
        };
        let RV = {}, GO_REVISI = false;
        const revNote = r => r.status === 'revisi' && RV[r.id] ? `<div class="ps-file" style="color:#b45309">Revisi: ${esc(cut(RV[r.id], 120))}</div>` : '';
        function syncRev() { const b = document.querySelector('[data-revisi-baru]'); if (!b) return; const on = document.querySelector('.ps-tabs button.on'); b.style.display = on && on.dataset.tab === 'revisi' ? '' : 'none'; }
        document.addEventListener('click', e => { if (e.target.closest && e.target.closest('[data-tab]')) setTimeout(syncRev, 0); });
        const _psn = LIVE.pesanan;
        LIVE.pesanan = async function () {
            HK = {}; HKERR = ''; FK = {};
            try {
                const pf = await db.from('pesanan').select('id,file_url').not('file_url', 'is', null).limit(1000);
                const ls = (pf.data || []).filter(x => x.file_url);
                if (ls.length) {
                    const sg = await db.storage.from('berkas').createSignedUrls(ls.map(x => x.file_url), 21600), mp = {};
                    (sg.data || []).forEach(x => { if (x.signedUrl) mp[x.path] = x.signedUrl; });
                    ls.forEach(x => { if (mp[x.file_url]) FK[x.id] = { url: mp[x.file_url], nama: String(x.file_url).split('/').pop().replace(/^(hasil-\d+-)?\d+-/, '') }; });
                }
            } catch (e) { }
            AWALREV = {};
            try {
                const [r1, r2] = await Promise.all([db.from('pesan').select('pesanan_id,dibuat').like('isi', 'REVISI:%').order('dibuat').limit(1000), db.from('pesan').select('pesanan_id,dibuat').like('isi', '%Permintaan revisi ke-%').order('dibuat').limit(1000)]);
                [...(r1.data || []), ...(r2.data || [])].forEach(x => { const t = new Date(x.dibuat).getTime(); if (!(AWALREV[x.pesanan_id] <= t)) AWALREV[x.pesanan_id] = t; });
            } catch (e) { }
            const h = await db.from('hasil_kerja').select('pesanan_id,nama_file,path,dibuat').order('dibuat', { ascending: false }).limit(1000);
            if (h.error) HKERR = 'tabel hasil_kerja belum tersedia';
            else if ((h.data || []).length) {
                const u = await db.storage.from('hasil-kerja').createSignedUrls(h.data.map(x => x.path), 604800), m = {};
                (u.data || []).forEach(x => { if (x.signedUrl) m[x.path] = x.signedUrl; });
                h.data.forEach(x => { if (!m[x.path]) return; const aw = AWALREV[x.pesanan_id]; if (aw !== undefined && new Date(x.dibuat).getTime() >= aw) return; /* hasil revisi tidak ditampilkan di admin */ (HK[x.pesanan_id] = HK[x.pesanan_id] || []).push({ nama: x.nama_file, url: m[x.path], dibuat: x.dibuat }); });
            }
            RV = {};
            const v = await db.from('pesan').select('pesanan_id,isi,dibuat').like('isi', 'REVISI:%').order('dibuat', { ascending: false }).limit(500);
            (v.data || []).forEach(x => { if (!RV[x.pesanan_id]) RV[x.pesanan_id] = String(x.isi).replace(/^REVISI:\s*/, ''); });
            const out = await _psn.apply(this, arguments);
            setTimeout(() => { if (GO_REVISI && liveBox()) { GO_REVISI = false; const t = document.querySelector('.ps-tabs [data-tab="revisi"]'); if (t) t.click(); } syncRev(); }, 80);
            return out;
        };

        /* ===== Tombol kirim tugas revisi ke karyawan ===== */
        document.addEventListener('click', async e => {
            if (!(e.target.closest && e.target.closest('[data-revisi-baru]'))) return; e.preventDefault();
            const el = (D.L || []).filter(r => r.spesialis_id && (r.status === 'dikerjakan' || r.status === 'selesai'));
            if (!el.length) return alert('Belum ada tugas yang bisa direvisi. Tugas harus sudah diklaim karyawan dan berstatus Dikerjakan atau Selesai.');
            const p = await db.from('profiles').select('id,nama').in('id', [...new Set(el.map(r => r.spesialis_id))]), nm = Object.fromEntries((p.data || []).map(x => [x.id, x.nama]));
            const { m, close } = dialog(`<div class="lo-head"><div><h2>Kirim Tugas Revisi</h2><p>Revisi langsung dikirim ke karyawan yang mengerjakan.</p></div></div>` + fld('Tugas', `<select data-f="p" ${inp}>${el.map(r => `<option value="${r.id}">${esc(kodeOrd(r))} · ${esc(cut(r.judul || r.layanan || '', 40))} → ${esc(nm[r.spesialis_id] || 'Karyawan')}</option>`).join('')}</select>`) + fld('Catatan revisi', `<textarea data-f="c" rows="3" ${inp}></textarea>`) + fld('Batas baru (opsional)', `<input data-f="d" type="date" ${inp}>`) + foot);
            simpanModal(m, close, async f => {
                const id = f('[data-f=p]').value, c = f('[data-f=c]').value.trim(), d = f('[data-f=d]').value;
                if (!c) return { error: { message: 'Isi catatan revisi.' } };
                const up = { status: 'revisi' }; if (d) up.deadline = new Date(d + 'T23:59:00').toISOString();
                const a = await db.from('pesanan').update(up).eq('id', id); if (a.error) return a;
                const b = await db.from('pesan').insert({ pesanan_id: id, isi: 'REVISI: ' + c }); if (b.error) return { error: { message: 'Status revisi terkirim, tetapi catatan gagal tersimpan: ' + b.error.message } };
                await db.from('revisi_pesanan').insert({ pesanan_id: id, catatan: c, batas: d || null });
                GO_REVISI = true; return { error: null };
            });
        });

        /* ===== Data User: Status Akun langsung ke database ===== */
        let ST = {}, AKT = {};
        const statusCell = u => `<span data-uid="${esc(u.id)}" style="display:contents">${statusInner(u)}</span>`;
        const statusInner = u => {
            if (ST === null) return '<small style="color:#9a9eac">Jalankan SQL dulu</small>';
            const beku = String(ST[u.id] || 'aktif').toLowerCase() === 'dibekukan';
            if (beku) return `<span class="du-seg r">${ic('lock')}Dibekukan</span>`;
            return AKT[u.id] ? '<span class="du-seg t"><i class="dot"></i>Aktif</span>' : '<span class="du-seg g"><i class="dot"></i>Tidak aktif</span>';
        };
        const _du = LIVE['data-user'];
        LIVE['data-user'] = async function () {
            pingAktif();
            const r = await db.from('profiles').select('id,status_akun');
            ST = r.error ? null : Object.fromEntries((r.data || []).map(x => [x.id, x.status_akun]));
            const ak = await db.rpc('daftar_aktif');
            AKT = ak.error ? {} : Object.fromEntries((ak.data || []).map(x => [String(x.id), !!x.aktif]));
            // Influencer (aplikasi mitra) mengirim sinyal aktif lewat mitra_ping(); digabung ke daftar aktif
            const ma = await db.rpc('mitra_daftar_aktif');
            if (!ma.error) (ma.data || []).forEach(x => { AKT[String(x.id)] = !!x.aktif; });
            const hasil = await _du.apply(this, arguments);
            const bx = liveBox();
            if (bx) {
                if (D && D.mpErr) bx.insertAdjacentHTML('beforeend', panel('Akun Influencer Belum Terbaca', 'Data profil influencer dari aplikasi mitra belum bisa dibaca admin.', `<p style="font-size:13px;color:#6b6f7e">Tabel <b>mitra_profiles</b> belum bisa dibaca (${esc(D.mpErr)}). Jalankan SQL ini di SQL Editor Supabase, lalu muat ulang halaman.</p><pre style="white-space:pre-wrap;font-size:12px;background:#f4f4fa;padding:12px;border-radius:10px;margin-top:10px">${esc(SQL_MITRA)}</pre>`));
                else if (ma.error && (D.U || []).some(u => u.peran === 'influencer')) bx.insertAdjacentHTML('beforeend', `<p style="font-size:13px;color:#6b6f7e;margin:12px 0">Status <b>Aktif</b> influencer butuh fungsi <b>mitra_daftar_aktif</b> (${esc(ma.error.message)}). Jalankan SQL di bagian Data Mitra (eduservice-sinkron-influencer.sql), lalu muat ulang halaman.</p>`);
            }
            return hasil;
        };

        // Deteksi aktif: kirim sinyal tiap 30 dtk; halaman Data User ikut menyegarkan tiap 15 dtk
        setInterval(pingAktif, 5000);
        setInterval(() => { const ae = document.activeElement; if (AUTH && NOW_PAGE === 'data-user' && !document.hidden && modal.hidden && !document.querySelector('.lo-backdrop:not([hidden]):not(#logoutModal)') && !(ae && /^(INPUT|SELECT|TEXTAREA)$/.test(ae.tagName))) jalankan('data-user'); }, 60000);
        // Status Aktif disegarkan tiap 5 detik tanpa memuat ulang seluruh tabel
        let _segarAktif = false;
        setInterval(async () => {
            if (_segarAktif || !AUTH || NOW_PAGE !== 'data-user' || document.hidden) return; _segarAktif = true;
            try {
                const [a, m] = await Promise.all([db.rpc('daftar_aktif'), db.rpc('mitra_daftar_aktif')]), N = {};
                if (!a.error) (a.data || []).forEach(x => { N[String(x.id)] = !!x.aktif; });
                if (!m.error) (m.data || []).forEach(x => { N[String(x.id)] = !!x.aktif; });
                if (a.error && m.error) return; AKT = N;
                document.querySelectorAll('main[data-page="data-user"] [data-uid]').forEach(el => { el.innerHTML = statusInner({ id: el.dataset.uid }); });
            } catch (e) { } finally { _segarAktif = false; }
        }, 5000);

        // Kunci zoom: cubit layar, Ctrl+scroll, Ctrl +/-/0
        ['gesturestart', 'gesturechange', 'gestureend'].forEach(function (e) { document.addEventListener(e, function (ev) { ev.preventDefault() }) });
        window.addEventListener('wheel', function (e) { if (e.ctrlKey) e.preventDefault() }, { passive: false });
        window.addEventListener('keydown', function (e) { if ((e.ctrlKey || e.metaKey) && ['+', '=', '-', '_', '0'].indexOf(e.key) > -1) e.preventDefault() });
        db.auth.getSession().then(async ({ data }) => { if (data.session) AUTH = await ambilAdmin(data.session.user); }).catch(() => { }).finally(() => { pingAktif(); if (AUTH && !location.hash.slice(1)) location.hash = beranda(); else route(); });

    
