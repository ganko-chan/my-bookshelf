let allBooks = [];

// CSV読み込み
async function loadBooks() {
  try {
    const response = await fetch('books.csv');
    let text = await response.text();
    // UTF-8 BOMを除去
    text = text.replace(/^\uFEFF/, '');
    allBooks = parseCSV(text);
    console.log('読み込んだデータサンプル:', allBooks[0]); // 確認用
    updateMeter();
    renderBooks('all');
  } catch (error) {
    console.error('CSVの読み込みに失敗しました:', error);
    document.getElementById('book-grid').innerHTML =
      '<p>books.csvの読み込みに失敗しました。ローカルサーバー経由で開いているか確認してください。</p>';
  }
}

// ダブルクォーテーション内のカンマにも対応したCSVパーサー
function parseCSVLine(line) {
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
    } else if (char === ',' && !inQuotes) {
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
  const lines = text.trim().split(/\r?\n/).filter(line => line.trim() !== '');
  if (lines.length < 2) return [];

  const headers = parseCSVLine(lines[0]).map(h => h.replace(/^"|"$/g, '').trim());

  return lines.slice(1).map(line => {
    const values = parseCSVLine(line).map(v => v.replace(/^"|"$/g, '').trim());
    const book = {};
    headers.forEach((header, i) => {
      book[header] = values[i] ?? '';
    });
    return book;
  });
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

// 本棚の描画
function renderBooks(filter) {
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

  filtered.forEach(book => {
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
      badgeHtml = `<span class="badge unread">${book['状態'] || '積読'}</span>`;
    }

    const coverUrl = isbn ? `https://cover.openbd.jp/${isbn}.jpg` : '';
    const safeTitle = title.replace(/'/g, '&#39;').replace(/"/g, '&quot;');
    const coverHtml = coverUrl
      ? `<img src="${coverUrl}" alt="${safeTitle}" onerror="this.outerHTML='<div class=\\'no-cover\\'>${safeTitle}</div>'">`
      : `<div class="no-cover">${safeTitle}</div>`;

    card.innerHTML = `
      <div class="cover-wrapper">
        ${coverHtml}
        ${badgeHtml}
      </div>
      <div class="book-title" title="${safeTitle}">${title}</div>
      <div class="book-author">${author}</div>
    `;
    grid.appendChild(card);
  });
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