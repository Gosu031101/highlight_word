// State & Colors (Giữ nguyên phần đầu)
let state = {
    globalEnabled: true,
    groups: [
        { id: 1, name: 'Mặc định', enabled: true, expanded: true, color: 'bg-green-500', words: [] }
    ]
};

const COLORS = [
    { class: 'bg-green-500', hex: '#22c55e' },
    { class: 'bg-red-500', hex: '#ef4444' },
    { class: 'bg-blue-500', hex: '#3b82f6' },
    { class: 'bg-yellow-500', hex: '#eab308' },
    { class: 'bg-purple-500', hex: '#a855f7' },
    { class: 'bg-pink-500', hex: '#ec4899' },
    { class: 'bg-orange-500', hex: '#f97316' },
    { class: 'bg-gray-500', hex: '#6b7280' }
];

let editingCtx = null;
let scheduleCtx = null;

// DOM Elements
const groupsListEl = document.getElementById('groupsList');
const searchInput = document.getElementById('searchInput');
const globalToggle = document.getElementById('globalToggle');
const modalAddEdit = document.getElementById('modalAddEdit');
const modalSchedule = document.getElementById('modalSchedule');

// --- INIT ---
document.addEventListener('DOMContentLoaded', () => {
    loadData();
    setupEventListeners();
});

function loadData() {
    chrome.storage.sync.get(['highlightData'], (result) => {
        if (result.highlightData) {
            state = result.highlightData;
            // Migration: Đảm bảo dữ liệu cũ không bị lỗi
            state.groups.forEach(g => { 
                if(!g.color) g.color = 'bg-green-500';
                g.words.forEach(w => {
                    if(!w.schedule) w.schedule = { active: false, start: '09:00', end: '17:00', specificDates: [] };
                });
            });
        }
        globalToggle.checked = state.globalEnabled;
        render();
    });
}

function saveData() {
    chrome.storage.sync.set({ highlightData: state }, () => {
        // Gửi tin nhắn cập nhật cho TẤT CẢ các tab đang mở
        chrome.tabs.query({}, (tabs) => {
            tabs.forEach(tab => {
                if(tab.id) {
                    chrome.tabs.sendMessage(tab.id, { action: "updateHighlight", data: state }).catch(() => {
                        // Bỏ qua lỗi nếu tab không chạy content script (ví dụ trang cài đặt Chrome)
                    });
                }
            });
        });
    });
}

function setupEventListeners() {
    globalToggle.addEventListener('change', (e) => {
        state.globalEnabled = e.target.checked;
        saveData();
    });

    document.getElementById('refreshBtn').addEventListener('click', () => {
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            if(tabs[0]?.id) chrome.tabs.reload(tabs[0].id);
        });
    });

    searchInput.addEventListener('input', render);

    document.getElementById('addBtn').addEventListener('click', () => openAddModal());

    document.querySelectorAll('.close-modal').forEach(btn => {
        btn.addEventListener('click', () => {
            modalAddEdit.classList.add('hidden');
            modalSchedule.classList.add('hidden');
        });
    });

    document.querySelectorAll('.tab').forEach(tab => {
        tab.addEventListener('click', (e) => {
            if(editingCtx && editingCtx.isEdit) return; 
            document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
            e.target.classList.add('active');
            
            const type = e.target.dataset.tab;
            if (type === 'word') {
                document.getElementById('formWord').classList.remove('hidden');
                document.getElementById('formGroup').classList.add('hidden');
                document.getElementById('colorLabel').textContent = "Màu từ khóa";
            } else {
                document.getElementById('formWord').classList.add('hidden');
                document.getElementById('formGroup').classList.remove('hidden');
                document.getElementById('colorLabel').textContent = "Màu đại diện nhóm";
            }
        });
    });

    const picker = document.getElementById('colorPicker');
    COLORS.forEach(c => {
        const circle = document.createElement('div');
        circle.className = `color-circle ${c.class}`;
        circle.style.backgroundColor = c.hex;
        circle.dataset.class = c.class;
        circle.addEventListener('click', () => {
            document.querySelectorAll('.color-circle').forEach(el => el.classList.remove('selected'));
            circle.classList.add('selected');
        });
        picker.appendChild(circle);
    });

    document.getElementById('btnSaveModal').addEventListener('click', handleSaveModal);

    document.getElementById('btnAddDate').addEventListener('click', () => {
        const dateVal = document.getElementById('inputScheduleDate').value;
        if (!dateVal) return;
        
        const container = document.getElementById('datesList');
        // Tránh trùng ngày
        if([...container.querySelectorAll('.date-chip')].some(el => el.dataset.date === dateVal)) return;

        const chip = document.createElement('span');
        chip.className = 'date-chip';
        chip.dataset.date = dateVal;
        chip.innerHTML = `${dateVal.split('-').reverse().join('/')} <span class="remove-date">×</span>`;
        chip.querySelector('.remove-date').onclick = () => chip.remove();
        
        container.appendChild(chip);
        document.getElementById('inputScheduleDate').value = '';
    });

    document.getElementById('btnSaveSchedule').addEventListener('click', handleSaveSchedule);
}

// --- RENDER ---
function render() {
    groupsListEl.innerHTML = '';
    const term = searchInput.value.toLowerCase();

    state.groups.forEach(group => {
        const matchGroup = group.name.toLowerCase().includes(term);
        const matchWords = group.words.filter(w => w.text.toLowerCase().includes(term));
        
        if (!matchGroup && matchWords.length === 0 && term) return;

        const groupEl = document.createElement('div');
        groupEl.className = 'group-item';
        
        // GROUP HEADER
        const header = document.createElement('div');
        header.className = 'group-header';
        const groupColorHex = COLORS.find(c => c.class === (group.color || 'bg-green-500'))?.hex;
        header.style.borderLeft = `4px solid ${groupColorHex}`;

        const titleArea = document.createElement('div');
        titleArea.className = 'group-title-area';
        titleArea.innerHTML = `<span>${group.name}</span>`;
        titleArea.addEventListener('click', () => {
            group.expanded = !group.expanded;
            saveData();
            render();
        });

        const actionsDiv = document.createElement('div');
        actionsDiv.className = 'group-actions';

        // Toggle Group
        const toggleLabel = document.createElement('label');
        toggleLabel.className = 'switch sm';
        const toggleInput = document.createElement('input');
        toggleInput.type = 'checkbox';
        toggleInput.checked = group.enabled;
        toggleInput.addEventListener('change', () => {
            group.enabled = toggleInput.checked;
            saveData();
        });
        const slider = document.createElement('span');
        slider.className = 'slider round';
        toggleLabel.appendChild(toggleInput);
        toggleLabel.appendChild(slider);

        const editBtn = document.createElement('button');
        editBtn.className = 'action-icon';
        editBtn.innerHTML = '✎';
        editBtn.title = 'Sửa nhóm';
        editBtn.addEventListener('click', () => openEditGroup(group));

        const deleteBtn = document.createElement('button');
        deleteBtn.className = 'action-icon delete';
        deleteBtn.innerHTML = '🗑';
        deleteBtn.title = 'Xóa nhóm';
        deleteBtn.addEventListener('click', () => {
            if(confirm(`Xóa nhóm "${group.name}"?`)) {
                state.groups = state.groups.filter(g => g.id !== group.id);
                saveData();
                render();
            }
        });

        const expandIcon = document.createElement('span');
        expandIcon.style.fontSize = '12px';
        expandIcon.style.color = '#999';
        expandIcon.textContent = group.expanded ? '▲' : '▼';

        actionsDiv.appendChild(toggleLabel);
        actionsDiv.appendChild(editBtn);
        actionsDiv.appendChild(deleteBtn);
        actionsDiv.appendChild(expandIcon);

        header.appendChild(titleArea);
        header.appendChild(actionsDiv);
        groupEl.appendChild(header);

        // WORD LIST
        if (group.expanded) {
            const list = document.createElement('div');
            list.className = 'word-list';
            
            const wordsToShow = term ? matchWords : group.words;

            if (wordsToShow.length === 0) {
                list.innerHTML = '<div style="padding:10px;text-align:center;color:#ccc;font-style:italic;font-size:12px">Trống</div>';
            } else {
                wordsToShow.forEach(word => {
                    const item = document.createElement('div');
                    item.className = 'word-item';
                    
                    const colorHex = COLORS.find(c => c.class === word.bg)?.hex || '#ccc';
                    
                    const contentDiv = document.createElement('div');
                    contentDiv.style.cssText = 'display:flex;align-items:center;gap:5px;overflow:hidden';
                    
                    const chip = document.createElement('span');
                    chip.className = 'word-chip';
                    chip.style.backgroundColor = colorHex;
                    chip.title = word.text;
                    chip.textContent = word.text;
                    contentDiv.appendChild(chip);

                    // Icon đồng hồ nếu có lịch
                    if(word.schedule && word.schedule.active) {
                        const clock = document.createElement('span');
                        clock.textContent = '🕒';
                        clock.style.fontSize = '12px';
                        clock.title = `Lịch: ${word.schedule.start} - ${word.schedule.end}`;
                        contentDiv.appendChild(clock);
                    }

                    const wordActions = document.createElement('div');
                    wordActions.style.cssText = 'display:flex;align-items:center;gap:5px';

                    const editWBtn = document.createElement('button');
                    editWBtn.className = 'action-icon';
                    editWBtn.innerHTML = '✎';
                    editWBtn.addEventListener('click', () => openEditWord(group.id, word));

                    const delWBtn = document.createElement('button');
                    delWBtn.className = 'action-icon delete';
                    delWBtn.innerHTML = '🗑';
                    delWBtn.addEventListener('click', () => {
                        if(confirm('Xóa từ khóa này?')) {
                            group.words = group.words.filter(w => w.id !== word.id);
                            saveData();
                            render();
                        }
                    });

                    // Nút Lịch Trình
                    const schBtn = document.createElement('button');
                    schBtn.className = 'action-icon';
                    schBtn.innerHTML = '📅';
                    if(word.schedule && word.schedule.active) schBtn.style.color = '#059669'; // Xanh lá nếu đang bật
                    schBtn.addEventListener('click', () => openSchedule(group.id, word));

                    const wToggleLabel = document.createElement('label');
                    wToggleLabel.className = 'switch sm';
                    const wToggleInput = document.createElement('input');
                    wToggleInput.type = 'checkbox';
                    wToggleInput.checked = word.enabled;
                    wToggleInput.addEventListener('change', () => {
                        word.enabled = wToggleInput.checked;
                        saveData();
                    });
                    const wSlider = document.createElement('span');
                    wSlider.className = 'slider round';
                    wToggleLabel.appendChild(wToggleInput);
                    wToggleLabel.appendChild(wSlider);

                    wordActions.appendChild(editWBtn);
                    wordActions.appendChild(delWBtn);
                    
                    const sep = document.createElement('div');
                    sep.style.cssText = 'width:1px;height:12px;background:#ddd;margin:0 2px';
                    wordActions.appendChild(sep);
                    
                    wordActions.appendChild(schBtn);
                    wordActions.appendChild(wToggleLabel);

                    item.appendChild(contentDiv);
                    item.appendChild(wordActions);
                    list.appendChild(item);
                });
            }
            groupEl.appendChild(list);
        }

        groupsListEl.appendChild(groupEl);
    });
}

// --- LOGIC MODALS ---

function openAddModal() {
    editingCtx = null; 
    document.getElementById('modalTitle').textContent = 'Thêm Mới';
    document.getElementById('modalTabs').classList.remove('hidden'); 
    document.getElementById('groupSelectContainer').classList.remove('hidden');
    
    document.querySelector('.tab[data-tab="word"]').click();
    
    document.getElementById('inputWordText').value = '';
    document.getElementById('inputGroupName').value = '';
    resetColorPicker('bg-green-500');
    
    populateGroupSelect();
    modalAddEdit.classList.remove('hidden');
}

function openEditGroup(group) {
    editingCtx = { type: 'group', gid: group.id, isEdit: true };
    
    document.getElementById('modalTitle').textContent = 'Sửa Nhóm';
    document.getElementById('modalTabs').classList.add('hidden'); 
    
    document.getElementById('formWord').classList.add('hidden');
    document.getElementById('formGroup').classList.remove('hidden');
    document.getElementById('colorLabel').textContent = "Màu đại diện nhóm";
    
    document.getElementById('inputGroupName').value = group.name;
    resetColorPicker(group.color || 'bg-green-500');

    modalAddEdit.classList.remove('hidden');
}

function openEditWord(gid, word) {
    editingCtx = { type: 'word', gid: gid, wid: word.id, isEdit: true };
    
    document.getElementById('modalTitle').textContent = 'Sửa Từ Khóa';
    document.getElementById('modalTabs').classList.add('hidden');
    
    document.getElementById('formWord').classList.remove('hidden');
    document.getElementById('formGroup').classList.add('hidden');
    document.getElementById('colorLabel').textContent = "Màu từ khóa";
    document.getElementById('groupSelectContainer').classList.add('hidden');
    
    document.getElementById('inputWordText').value = word.text;
    resetColorPicker(word.bg);
    
    modalAddEdit.classList.remove('hidden');
}

function populateGroupSelect() {
    const sel = document.getElementById('selectGroup');
    sel.innerHTML = '';
    state.groups.forEach(g => {
        const opt = document.createElement('option');
        opt.value = g.id;
        opt.textContent = g.name;
        sel.appendChild(opt);
    });
}

function resetColorPicker(activeClass) {
    document.querySelectorAll('.color-circle').forEach(el => {
        el.classList.remove('selected');
        if(el.dataset.class === activeClass) el.classList.add('selected');
    });
}

function handleSaveModal() {
    const isGroupMode = !document.getElementById('formGroup').classList.contains('hidden');
    const selectedColorEl = document.querySelector('.color-circle.selected');
    const selectedColor = selectedColorEl ? selectedColorEl.dataset.class : 'bg-green-500';

    if (isGroupMode) {
        const name = document.getElementById('inputGroupName').value.trim();
        if(!name) return alert("Nhập tên nhóm!");

        if (editingCtx && editingCtx.isEdit && editingCtx.type === 'group') {
            const g = state.groups.find(x => x.id === editingCtx.gid);
            if(g) {
                g.name = name;
                g.color = selectedColor;
            }
        } else {
            state.groups.push({
                id: Date.now(),
                name: name,
                color: selectedColor,
                enabled: true,
                expanded: true,
                words: []
            });
        }
    } else {
        const text = document.getElementById('inputWordText').value.trim();
        if(!text) return alert("Nhập từ khóa!");

        if (editingCtx && editingCtx.isEdit && editingCtx.type === 'word') {
            const g = state.groups.find(x => x.id === editingCtx.gid);
            const w = g?.words.find(x => x.id === editingCtx.wid);
            if(w) {
                w.text = text;
                w.bg = selectedColor;
            }
        } else {
            const gid = Number(document.getElementById('selectGroup').value);
            const g = state.groups.find(x => x.id === gid);
            if(g) {
                const newWord = {
                    id: Date.now(),
                    text: text,
                    bg: selectedColor,
                    enabled: true,
                    schedule: { active: false, start: '09:00', end: '17:00', specificDates: [] }
                };
                g.words.push(newWord);
                g.expanded = true;
            }
        }
    }

    saveData();
    render();
    modalAddEdit.classList.add('hidden');
}

// --- SCHEDULE LOGIC ---
function openSchedule(gid, wid) {
    scheduleCtx = { gid, wid };
    const g = state.groups.find(x => x.id === gid);
    const w = g.words.find(x => x.id === wid);
    // Đảm bảo có dữ liệu mặc định
    const s = w.schedule || { active: false, start: '09:00', end: '17:00', specificDates: [] };

    document.getElementById('scheduleActive').checked = s.active;
    document.getElementById('inputStartTime').value = s.start || "09:00";
    document.getElementById('inputEndTime').value = s.end || "17:00";
    
    // Render Dates
    const list = document.getElementById('datesList');
    list.innerHTML = '';
    if(s.specificDates) {
        s.specificDates.forEach(date => {
            const chip = document.createElement('span');
            chip.className = 'date-chip';
            chip.dataset.date = date;
            chip.innerHTML = `${date.split('-').reverse().join('/')} <span class="remove-date">×</span>`;
            chip.querySelector('.remove-date').onclick = () => chip.remove();
            list.appendChild(chip);
        });
    }

    modalSchedule.classList.remove('hidden');
}

function handleSaveSchedule() {
    if(!scheduleCtx) return;
    
    const active = document.getElementById('scheduleActive').checked;
    let start = document.getElementById('inputStartTime').value;
    let end = document.getElementById('inputEndTime').value;
    
    // Fallback nếu người dùng xóa trắng giờ
    if(!start) start = "00:00";
    if(!end) end = "23:59";
    
    const specificDates = [];
    document.querySelectorAll('#datesList .date-chip').forEach(el => {
        specificDates.push(el.dataset.date);
    });

    const g = state.groups.find(x => x.id === scheduleCtx.gid);
    const w = g.words.find(x => x.id === scheduleCtx.wid);
    
    if(w) {
        w.schedule = { active, start, end, specificDates: specificDates.sort() };
        saveData();
        render();
    }
    
    modalSchedule.classList.add('hidden');
}