// content.js
let highlightData = null;

const COLORS_MAP = {
    'bg-green-500': '#22c55e',
    'bg-red-500': '#ef4444',
    'bg-blue-500': '#3b82f6',
    'bg-yellow-500': '#eab308',
    'bg-purple-500': '#a855f7',
    'bg-pink-500': '#ec4899',
    'bg-orange-500': '#f97316',
    'bg-gray-500': '#6b7280'
};

// Lắng nghe dữ liệu từ Popup gửi sang ngay lập tức
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "updateHighlight") {
        highlightData = request.data;
        applyHighlights();
    }
});

// Lấy dữ liệu khi tải trang
chrome.storage.sync.get(['highlightData'], (result) => {
    if (result.highlightData) {
        highlightData = result.highlightData;
        applyHighlights();
    }
});

function applyHighlights() {
    // Luôn xóa highlight cũ trước khi tính toán lại
    removeHighlights();

    if (!highlightData || !highlightData.globalEnabled) return;

    const keywordMap = new Map(); 

    // Lấy ngày giờ hiện tại theo máy tính người dùng (Local Time)
    const now = new Date();
    const currentMinutes = now.getHours() * 60 + now.getMinutes();
    
    // Format YYYY-MM-DD theo giờ địa phương (fix lỗi UTC)
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const todayStr = `${year}-${month}-${day}`;

    highlightData.groups.forEach(group => {
        if (!group.enabled) return;

        group.words.forEach(word => {
            if (!word.enabled) return;

            // KIỂM TRA LỊCH TRÌNH
            if (word.schedule && word.schedule.active) {
                // 1. Kiểm tra Ngày (Nếu danh sách ngày không rỗng thì phải check)
                if (word.schedule.specificDates && word.schedule.specificDates.length > 0) {
                    if (!word.schedule.specificDates.includes(todayStr)) return; // Không đúng ngày -> Bỏ qua
                }
                
                // 2. Kiểm tra Giờ
                // Mặc định nếu không nhập là 00:00 đến 23:59
                const startStr = word.schedule.start || "00:00";
                const endStr = word.schedule.end || "23:59";

                const [sH, sM] = startStr.split(':').map(Number);
                const [eH, eM] = endStr.split(':').map(Number);
                
                const startMins = sH * 60 + sM;
                const endMins = eH * 60 + eM;

                // Nếu giờ hiện tại nằm ngoài khoảng cho phép -> Bỏ qua
                if (currentMinutes < startMins || currentMinutes > endMins) return;
            }

            // Nếu thỏa mãn mọi điều kiện, thêm vào danh sách cần highlight
            const keys = word.text.split(',').map(k => k.trim().toLowerCase()).filter(k => k);
            const style = {
                bg: COLORS_MAP[word.bg] || '#ffff00', // Màu từ khóa
                groupColor: COLORS_MAP[group.color] || '#22c55e', // Màu nhóm (fallback)
                color: '#ffffff'
            };

            keys.forEach(k => {
                keywordMap.set(k, style);
            });
        });
    });

    if (keywordMap.size === 0) return;

    walk(document.body, keywordMap);
}

function removeHighlights() {
    const highlights = document.querySelectorAll('span.hw-highlight-extension');
    highlights.forEach(span => {
        const parent = span.parentNode;
        if (parent) {
            parent.replaceChild(document.createTextNode(span.textContent), span);
            parent.normalize();
        }
    });
}

function walk(node, map) {
    // Bỏ qua các thẻ input, script, style...
    if (node.nodeType === 1) {
        if (['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'NOSCRIPT', 'CODE', 'PRE'].includes(node.nodeName)) return;
        if (node.classList.contains('hw-highlight-extension')) return;
        if (node.isContentEditable) return; // Tránh lỗi khi người dùng đang gõ văn bản
    }

    if (node.nodeType === 3) { // Text node
        const text = node.nodeValue;
        if (!text.trim()) return;

        const escapeRegExp = (string) => string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const keys = Array.from(map.keys()).sort((a,b) => b.length - a.length); // Ưu tiên từ dài trước
        if (keys.length === 0) return;

        const regex = new RegExp(`\\b(${keys.map(escapeRegExp).join('|')})\\b`, 'gi');
        
        if (regex.test(text)) {
            const fragment = document.createDocumentFragment();
            let lastIdx = 0;
            regex.lastIndex = 0;
            let match;

            while ((match = regex.exec(text)) !== null) {
                if (match.index > lastIdx) {
                    fragment.appendChild(document.createTextNode(text.substring(lastIdx, match.index)));
                }

                const matchedStr = match[0];
                const lowerKey = matchedStr.toLowerCase();
                const style = map.get(lowerKey);

                const span = document.createElement('span');
                span.className = 'hw-highlight-extension';
                span.textContent = matchedStr;
                
                // Ưu tiên màu riêng của từ, nếu không có thì dùng màu nhóm
                // Lưu ý: logic popup đang lưu màu vào word.bg, nên ta dùng style.bg
                const bgColor = style.bg; 

                span.style.backgroundColor = bgColor;
                span.style.color = style.color;
                span.style.borderRadius = '3px';
                span.style.padding = '0 2px';
                span.style.boxShadow = '0 1px 2px rgba(0,0,0,0.2)';

                fragment.appendChild(span);
                lastIdx = regex.lastIndex;
            }

            if (lastIdx < text.length) {
                fragment.appendChild(document.createTextNode(text.substring(lastIdx)));
            }

            node.parentNode.replaceChild(fragment, node);
        }

    } else {
        for (let i = 0; i < node.childNodes.length; i++) {
            walk(node.childNodes[i], map);
        }
    }
}