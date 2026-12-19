// Supabase 프로젝트 설정값을 입력하세요.
const SUPABASE_URL = "https://kebacdrvbtfyzzzakpmv.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_DbCkylFdrZnWaynxWJ37WA_gmHnvonc";

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const $ = (id) => document.getElementById(id);
let targetDate = '';
let selectedSlot = null;
let reservations = [];
let isAdmin = false;

function kstNow() {
  return new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Seoul' }));
}
function dateString(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
// KST 기준 '어제 22:00 <= 현재 < 오늘 20:00'
function isOpen(now = kstNow()) {
  const minutes = now.getHours() * 60 + now.getMinutes();
  return minutes >= 22 * 60 || minutes < 20 * 60;
}
function getTargetDate() {
  const now = kstNow();
  if (now.getHours() >= 22) now.setDate(now.getDate() + 1);
  return dateString(now);
}
function escapeText(value) {
  return String(value).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}
function setStatus(message, error = false) {
  $('status').textContent = message;
  $('status').style.color = error ? '#fda4af' : '#c4b5fd';
}
function setAdminStatus(message, error = false) {
  $('adminStatus').textContent = message;
  $('adminStatus').style.color = error ? '#fda4af' : '#c4b5fd';
}
function checkConfig() {
  if (SUPABASE_URL.includes('여기에_') || SUPABASE_ANON_KEY.includes('여기에_')) {
    setStatus('app.js에 Supabase URL과 공개 키를 먼저 입력하세요.', true);
    $('bookButton').disabled = true;
    return false;
  }
  return true;
}
async function loadReservations() {
  const open = isOpen();
  targetDate = getTargetDate();
  $('dateLabel').textContent = `${targetDate} 예약 · ${open ? '예약·수정 가능 (20:00 마감)' : '마감 (22:00 오픈)'}`;
  const { data, error } = await sb.from('reservations')
    .select('id, booking_date, nickname, slot_number')
    .eq('booking_date', targetDate)
    .order('slot_number', { ascending: true });
  if (error) {
    setStatus('예약 현황을 불러오지 못했습니다: ' + error.message, true);
    return;
  }
  reservations = data || [];
  renderSlots(open);
  renderReservationList();
  if (isAdmin) renderAdminList(open);
}
function renderSlots(open = isOpen()) {
  const taken = new Map(reservations.map(r => [r.slot_number, r.nickname]));
  $('slots').innerHTML = '';
  for (let n = 1; n <= 12; n++) {
    const owner = taken.get(n);
    const button = document.createElement('button');
    button.className = 'slot' + (owner ? ' taken' : '') + (selectedSlot === n ? ' selected' : '');
    button.disabled = Boolean(owner) || !open;
    button.innerHTML = `<strong>${n}번</strong><small>${owner ? escapeText(owner) : (open ? '예약 가능' : '22시 오픈')}</small>`;
    button.addEventListener('click', () => {
      selectedSlot = n;
      renderSlots(open);
      updateBookButton(open);
    });
    $('slots').appendChild(button);
  }
  $('countLabel').textContent = `${reservations.length} / 12`;
  updateBookButton(open);
}
function updateBookButton(open = isOpen()) {
  $('bookButton').disabled = !open || !selectedSlot || reservations.some(r => r.slot_number === selectedSlot);
}
function renderReservationList() {
  const box = $('reservationList');
  if (!reservations.length) {
    box.innerHTML = '<div class="empty">아직 예약이 없습니다.</div>';
    return;
  }
  box.innerHTML = reservations
    .map(r => `<div class="reservation-row"><strong>${r.slot_number}번</strong><span>${escapeText(r.nickname)}</span></div>`)
    .join('');
}
async function book() {
  if (!isOpen()) return setStatus('예약·수정 가능 시간(어제 22:00 ~ 오늘 20:00 KST)이 아닙니다.', true);
  const nickname = $('nickname').value.trim();
  if (!nickname) return setStatus('닉네임을 입력하세요.', true);
  if (!selectedSlot) return setStatus('원하는 순번을 선택하세요.', true);
  $('bookButton').disabled = true;
  const { error } = await sb.rpc('book_rank_slot', {
    p_booking_date: targetDate,
    p_nickname: nickname,
    p_slot_number: selectedSlot
  });
  if (error) {
    setStatus(error.message, true);
  } else {
    setStatus(`${selectedSlot}번 예약이 완료됐습니다.`);
    selectedSlot = null;
    $('nickname').value = '';
  }
  await loadReservations();
}
function showAdmin() {
  $('adminPanel').classList.remove('hidden');
  $('adminPanel').scrollIntoView({ behavior: 'smooth' });
}
async function login() {
  const email = $('adminEmail').value.trim();
  const password = $('adminPassword').value;
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) return setAdminStatus('로그인 실패: ' + error.message, true);
  await refreshAdminState();
}
async function logout() {
  await sb.auth.signOut();
  await refreshAdminState();
}
async function refreshAdminState() {
  const { data: { user } } = await sb.auth.getUser();
  if (!user) {
    isAdmin = false;
  } else {
    const { data, error } = await sb.rpc('is_current_user_admin');
    isAdmin = !error && data === true;
  }
  $('adminLogin').classList.toggle('hidden', isAdmin);
  $('adminContent').classList.toggle('hidden', !isAdmin);
  $('logoutButton').classList.toggle('hidden', !isAdmin);
  if (isAdmin) {
    setAdminStatus('관리자 로그인 상태입니다.');
    renderAdminList(isOpen());
  } else if (user) {
    setAdminStatus('이 계정은 관리자 권한이 없습니다.', true);
    await sb.auth.signOut();
  }
}
function renderAdminList(open = isOpen()) {
  if (!isAdmin) return;
  const box = $('adminReservations');
  if (!reservations.length) {
    box.innerHTML = '<div class="empty">수정할 예약이 없습니다.</div>';
    return;
  }
  box.innerHTML = reservations.map(r => `
    <div class="admin-row" data-id="${r.id}">
      <span class="number">${r.slot_number}번</span>
      <input class="edit-name" maxlength="24" value="${escapeText(r.nickname)}" aria-label="닉네임" ${open ? '' : 'disabled'}>
      <select class="edit-slot" aria-label="순번" ${open ? '' : 'disabled'}>${Array.from({ length: 12 }, (_, i) => i + 1).map(n => `<option value="${n}" ${n === r.slot_number ? 'selected' : ''}>${n}번</option>`).join('')}</select>
      <button class="save-row primary" ${open ? '' : 'disabled'}>저장</button>
      <button class="delete-row danger" ${open ? '' : 'disabled'}>삭제</button>
    </div>`).join('');
  box.querySelectorAll('.save-row').forEach(b => b.addEventListener('click', saveAdminRow));
  box.querySelectorAll('.delete-row').forEach(b => b.addEventListener('click', deleteAdminRow));
}
async function saveAdminRow(event) {
  if (!isOpen()) return setAdminStatus('수정 가능 시간(어제 22:00 ~ 오늘 20:00 KST)이 아닙니다.', true);
  const row = event.target.closest('.admin-row');
  const id = row.dataset.id;
  const nickname = row.querySelector('.edit-name').value.trim();
  const slot_number = Number(row.querySelector('.edit-slot').value);
  if (!nickname) return setAdminStatus('닉네임을 입력하세요.', true);
  const { error } = await sb.from('reservations').update({ nickname, slot_number }).eq('id', id);
  if (error) setAdminStatus('수정 실패: ' + error.message, true);
  else setAdminStatus('예약을 수정했습니다.');
  await loadReservations();
}
async function deleteAdminRow(event) {
  if (!isOpen()) return setAdminStatus('수정 가능 시간(어제 22:00 ~ 오늘 20:00 KST)이 아닙니다.', true);
  const row = event.target.closest('.admin-row');
  if (!confirm('이 예약을 삭제할까요?')) return;
  const { error } = await sb.from('reservations').delete().eq('id', row.dataset.id);
  if (error) setAdminStatus('삭제 실패: ' + error.message, true);
  else setAdminStatus('예약을 삭제했습니다.');
  await loadReservations();
}
async function addAdminReservation() {
  if (!isOpen()) return setAdminStatus('수정 가능 시간(어제 22:00 ~ 오늘 20:00 KST)이 아닙니다.', true);
  const nickname = $('newNickname').value.trim();
  const slot_number = Number($('newSlot').value);
  if (!nickname) return setAdminStatus('닉네임을 입력하세요.', true);
  const { error } = await sb.from('reservations').insert({ booking_date: targetDate, nickname, slot_number });
  if (error) setAdminStatus('추가 실패: ' + error.message, true);
  else {
    setAdminStatus('예약을 추가했습니다.');
    $('newNickname').value = '';
  }
  await loadReservations();
}
function init() {
  for (let n = 1; n <= 12; n++) $('newSlot').add(new Option(`${n}번`, String(n)));
  $('bookButton').addEventListener('click', book);
  $('adminOpen').addEventListener('click', showAdmin);
  $('loginButton').addEventListener('click', login);
  $('logoutButton').addEventListener('click', logout);
  $('addButton').addEventListener('click', addAdminReservation);
  if (!checkConfig()) return;
  refreshAdminState().then(loadReservations);
  setInterval(loadReservations, 3000);
}
document.addEventListener('DOMContentLoaded', init);
