let selectedDoctor = null;
let selectedDate = null;
let selectedSlot = null;
let doctorsCache = {}; // doctor_id -> doctor record, populated by loadDoctors()

(async function guardAndInit() {
  const user = await Api.init();
  if (!user) { window.location.href = 'index.html'; return; }
  if (user.role !== 'patient') { window.location.href = 'doctor.html'; return; }

  document.getElementById('user-name').textContent = user.full_name;
  document.getElementById('vital-slot').innerHTML = vitalLineSvg();

  loadDoctors();
  loadMyAppointments();
})();

document.getElementById('logout-btn').addEventListener('click', async () => {
  await Api.logout();
  window.location.href = 'index.html';
});

document.getElementById('specialty-filter').addEventListener('input', debounce((e) => {
  loadDoctors(e.target.value.trim());
}, 250));

function debounce(fn, ms) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

async function loadDoctors(specialty) {
  const listEl = document.getElementById('doctors-list');
  try {
    const { doctors } = await Api.listDoctors(specialty);
    if (doctors.length === 0) {
      listEl.innerHTML = `<div class="empty-state">No doctors match that specialty yet.</div>`;
      return;
    }
    doctorsCache = Object.fromEntries(doctors.map((d) => [d.doctor_id, d]));

    listEl.innerHTML = doctors.map((doc) => `
      <div class="doctor-card">
        <div style="display:flex; gap:0.8rem;">
          <div class="doctor-avatar">${initials(doc.full_name)}</div>
          <div>
            <div class="doctor-name-row">
              <strong>${escapeHtml(doc.full_name)}</strong>
              <span class="specialty-tag">${escapeHtml(doc.specialty)}</span>
            </div>
            <p class="helper-text" style="margin:0.2rem 0 0;">${escapeHtml(doc.bio || '')}</p>
            <p class="helper-text" style="margin:0.2rem 0 0;">Fee: $${Number(doc.consultation_fee).toFixed(2)} · ${doc.years_experience} yrs experience</p>
          </div>
        </div>
        <button class="btn btn-ghost btn-sm book-btn" data-doctor-id="${doc.doctor_id}">Book</button>
      </div>
    `).join('');
    listEl.querySelectorAll('.book-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const doc = doctorsCache[btn.dataset.doctorId];
        openBooking(doc.doctor_id, doc.full_name, doc.specialty);
      });
    });
  } catch (err) {
    listEl.innerHTML = `<div class="empty-state">Couldn't load doctors: ${escapeHtml(err.message)}</div>`;
  }
}

function nextNDays(n) {
  const days = [];
  const today = new Date();
  for (let i = 0; i < n; i += 1) {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    days.push(d);
  }
  return days;
}

window.openBooking = function openBooking(doctorId, name, specialty) {
  selectedDoctor = doctorId;
  selectedSlot = null;
  document.getElementById('booking-panel').style.display = 'block';
  document.getElementById('booking-doctor-name').textContent = name;
  document.getElementById('booking-doctor-meta').textContent = specialty;
  document.getElementById('reason-block').style.display = 'none';
  document.getElementById('booking-panel').scrollIntoView({ behavior: 'smooth', block: 'nearest' });

  const dayPicker = document.getElementById('day-picker');
  const days = nextNDays(10);
  dayPicker.innerHTML = days.map((d, idx) => {
    const iso = toISODate(d);
    const label = d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' });
    return `<div class="day-chip${idx === 0 ? ' active' : ''}" data-date="${iso}">${label}</div>`;
  }).join('');

  dayPicker.querySelectorAll('.day-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      dayPicker.querySelectorAll('.day-chip').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      loadSlots(chip.dataset.date);
    });
  });

  loadSlots(toISODate(days[0]));
};

function toISODate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function loadSlots(date) {
  selectedDate = date;
  selectedSlot = null;
  document.getElementById('reason-block').style.display = 'none';
  const grid = document.getElementById('slots-grid');
  grid.innerHTML = `<p class="helper-text">Loading times…</p>`;
  try {
    const { slots } = await Api.getSlots(selectedDoctor, date);
    if (slots.length === 0) {
      grid.innerHTML = `<div class="empty-state" style="grid-column: 1/-1;">No open slots this day. Try another date.</div>`;
      return;
    }
    grid.innerHTML = slots.map((s) => `
      <button type="button" class="slot-btn" data-start="${s.startTime}" data-end="${s.endTime}">${formatTime(s.startTime)}</button>
    `).join('');
    grid.querySelectorAll('.slot-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        grid.querySelectorAll('.slot-btn').forEach((b) => b.classList.remove('selected'));
        btn.classList.add('selected');
        selectedSlot = { startTime: btn.dataset.start, endTime: btn.dataset.end };
        document.getElementById('reason-block').style.display = 'block';
      });
    });
  } catch (err) {
    grid.innerHTML = `<div class="empty-state">Couldn't load times: ${escapeHtml(err.message)}</div>`;
  }
}

document.getElementById('confirm-book-btn').addEventListener('click', async () => {
  if (!selectedDoctor || !selectedDate || !selectedSlot) return;
  const btn = document.getElementById('confirm-book-btn');
  btn.disabled = true;
  btn.textContent = 'Booking…';
  try {
    await Api.bookAppointment({
      doctorId: selectedDoctor,
      appointmentDate: selectedDate,
      startTime: selectedSlot.startTime,
      endTime: selectedSlot.endTime,
      reason: document.getElementById('reason').value.trim() || undefined,
    });
    showToast('Appointment booked — it is pending the doctor\'s confirmation.');
    document.getElementById('booking-panel').style.display = 'none';
    document.getElementById('reason').value = '';
    loadMyAppointments();
    loadSlots(selectedDate); // refresh so the taken slot disappears
  } catch (err) {
    showToast(err.message, true);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Confirm booking';
  }
});

async function loadMyAppointments() {
  const el = document.getElementById('appointments-list');
  try {
    const { appointments } = await Api.myAppointments();
    if (appointments.length === 0) {
      el.innerHTML = `<div class="empty-state">No appointments yet. Book one from the list on the left.</div>`;
      return;
    }
    el.innerHTML = appointments.map((a) => `
      <div class="appt-row">
        <div class="appt-date">${formatDate(a.appointment_date)}<br>${formatTime(a.start_time)}</div>
        <div>
          <strong>${escapeHtml(a.doctor_name)}</strong> <span class="specialty-tag">${escapeHtml(a.specialty)}</span>
          <br><span class="badge badge-${a.status}">${a.status.replace('_', ' ')}</span>
          ${a.reason ? `<p class="helper-text" style="margin:0.3rem 0 0;">${escapeHtml(a.reason)}</p>` : ''}
        </div>
        <div class="appt-actions">
          ${['pending', 'confirmed'].includes(a.status)
            ? `<button class="btn btn-danger btn-sm" onclick="cancelAppt(${a.id})">Cancel</button>`
            : ''}
        </div>
      </div>
    `).join('');
  } catch (err) {
    el.innerHTML = `<div class="empty-state">Couldn't load appointments: ${escapeHtml(err.message)}</div>`;
  }
}

window.cancelAppt = async function cancelAppt(id) {
  if (!confirm('Cancel this appointment?')) return;
  try {
    await Api.cancelAppointment(id);
    showToast('Appointment cancelled.');
    loadMyAppointments();
  } catch (err) {
    showToast(err.message, true);
  }
};

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str || '';
  return div.innerHTML;
}
