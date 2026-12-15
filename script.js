let allBooks = [];
const coverCache = new Map(); // ISBNごとの表紙URLキャッシュ

// CSV読み込み（UTF-8 / Shift-JIS 自動対応）
async function loadBooks() {
  try {
    const response = await fetch('books.csv');
    const buffer = await response.arrayBuffer();

    let text = new TextDecoder('utf-8').decode(buffer);
    if (text.includes('\uFFFD')) {
      text = new TextDecoder('shift-jis').decode(buffer);
    }

    text = text.replace(/^\uFEFF/, '');
    allBooks = parseCSV(text);
    updateMeter();
    await renderBooks('all');
  } catch (error) {
    console.error('CSVの読み込みに失敗しました:', error);
    document.getElementById('book-grid').innerHTML =
      '<p>CSVファイルの読み込みに失敗しました。</p>';
  }
}

// 1行パース（カンマ・タブ両対応）
function parseCSVLine(line, delimiter = ',') {
  const result = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    const nextChar = line[i + 1];

    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

function parseCSV(text) {
  const lines = text.split(/\r?\n/).filter(line => line.trim() !== '');
  if (lines.length === 0) return [];

  let headerIndex = lines.findIndex(line => line.includes('タイトル') && line.includes('著者名'));
  if (headerIndex === -1) headerIndex = 0;

  const headerLine = lines[headerIndex];
  const delimiter = headerLine.includes('\t') && !headerLine.includes(',') ? '\t' : ',';
  const headers = parseCSVLine(headerLine, delimiter).map(h => h.replace(/^"|"$/g, '').trim());

  return lines.slice(headerIndex + 1).map(line => {
    const values = parseCSVLine(line, delimiter).map(v => v.replace(/^"|"$/g, '').trim());
    const book = {};
    headers.forEach((header, i) => {
      book[header] = values[i] ?? '';
    });
    return book;
  }).filter(book => Object.values(book).some(v => v !== ''));
}

// Qiita記事のように api.openbd.jp から summary.cover を取得（なければGoogle Booksを試す）
async function fetchCoverUrl(isbn) {
  if (!isbn) return '';
  if (coverCache.has(isbn)) return coverCache.get(isbn);

  try {
    const res = await fetch(`https://api.openbd.jp/v1/get?isbn=${encodeURIComponent(isbn)}`);
    if (res.ok) {
      const data = await res.json();
      const openBdCover = data?.[0]?.summary?.cover;
      if (openBdCover) {
        coverCache.set(isbn, openBdCover);
        return openBdCover;
      }
    }
  } catch (e) {
    console.warn('OpenBD取得エラー:', isbn, e);
  }

  // OpenBDでcoverが空だった場合のフォールバック（Google Books）
  try {
    const gbRes = await fetch(`https://www.googleapis.com/books/v1/volumes?q=isbn:${encodeURIComponent(isbn)}`);
    if (gbRes.ok) {
      const gbData = await gbRes.json();
      const thumb = gbData?.items?.[0]?.volumeInfo?.imageLinks?.thumbnail;
      if (thumb) {
        const httpsThumb = thumb.replace(/^http:\/\//i, 'https://');
        coverCache.set(isbn, httpsThumb);
        return httpsThumb;
      }
    }
  } catch (e) {
    console.warn('Google Books取得エラー:', isbn, e);
  }

  coverCache.set(isbn, '');
  return '';
}

// 読了メーターの計算と更新（手放し済みを除外）
function updateMeter() {
  const ownedBooks = allBooks.filter(b => !isReleased(b));
  const readBooks = ownedBooks.filter(b => b['状態'] === '読了');

  const total = ownedBooks.length;
  const readCount = readBooks.length;
  const unreadCount = total - readCount;
  const rate = total > 0 ? Math.round((readCount / total) * 1000) / 10 : 0;

  document.getElementById('meter-stats').textContent =
    `${rate}% （読了 ${readCount}冊 / 全${total}冊・積読 ${unreadCount}冊）`;
  document.getElementById('progress-bar').style.width = `${rate}%`;
}

// 手放し済み判定
function isReleased(book) {
  const val = String(book['手放し済み'] || '').toUpperCase().trim();
  return val !== '' && val !== 'FALSE' && val !== '0' && val !== '未';
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// 本棚の描画
async function renderBooks(filter) {
  const grid = document.getElementById('book-grid');
  grid.innerHTML = '';

  const filtered = allBooks.filter(book => {
    const released = isReleased(book);
    if (filter === 'owned') return !released;
    if (filter === 'released') return released;
    if (filter === 'read') return !released && book['状態'] === '読了';
    if (filter === 'unread') return !released && book['状態'] !== '読了';
    return true;
  });

  for (const book of filtered) {
    const released = isReleased(book);
    const isRead = book['状態'] === '読了';
    const isbn = String(book['ISBN'] || '').replace(/[^0-9X]/gi, '').trim();
    const title = book['タイトル'] || 'タイトル未入力';
    const author = book['著者名'] || '';

    const card = document.createElement('div');
    card.className = `book-card ${released ? 'released' : ''}`;

    let badgeHtml = '';
    if (released) {
      badgeHtml = '<span class="badge released">手放し済</span>';
    } else if (isRead) {
      badgeHtml = '<span class="badge read">読了</span>';
    } else {
      badgeHtml = `<span class="badge unread">${escapeHtml(book['状態'] || '積読')}</span>`;
    }

    const coverUrl = await fetchCoverUrl(isbn);
    const safeTitle = escapeHtml(title);
    const safeAuthor = escapeHtml(author);

    const coverHtml = coverUrl
      ? `<img src="${escapeHtml(coverUrl)}" alt="${safeTitle}" loading="lazy" onerror="this.closest('.cover-wrapper').insertAdjacentHTML('afterbegin', '<div class=\\'no-cover\\'>${safeTitle}</div>'); this.remove();">`
      : `<div class="no-cover">${safeTitle}</div>`;

    card.innerHTML = `
      <div class="cover-wrapper">
        ${coverHtml}
        ${badgeHtml}
      </div>
      <div class="book-title" title="${safeTitle}">${safeTitle}</div>
      <div class="book-author">${safeAuthor}</div>
    `;
    grid.appendChild(card);
  }
}

// フィルターボタンのイベント
document.querySelectorAll('.filter-btn').forEach(btn => {
  btn.addEventListener('click', (e) => {
    document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
    e.target.classList.add('active');
    renderBooks(e.target.dataset.filter);
  });
});

loadBooks();
