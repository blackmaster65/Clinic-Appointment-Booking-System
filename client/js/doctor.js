const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

(async function guardAndInit() {
  const user = await Api.init();
  if (!user) { window.location.href = 'index.html'; return; }
  if (user.role !== 'doctor') { window.location.href = 'patient.html'; return; }

  document.getElementById('user-name').textContent = user.full_name;
  document.getElementById('vital-slot').innerHTML = vitalLineSvg();

  loadAvailability();
  loadAppointments();
})();

document.getElementById('logout-btn').addEventListener('click', async () => {
  await Api.logout();
  window.location.href = 'index.html';
});

document.getElementById('status-filter').addEventListener('change', () => loadAppointments());

function renderAvailabilityEditor(existing) {
  const byDay = {};
  existing.forEach((slot) => { byDay[slot.day_of_week] = slot; });

  const editor = document.getElementById('availability-editor');
  editor.innerHTML = DAYS.map((label, idx) => {
    const slot = byDay[idx];
    const enabled = Boolean(slot);
    return `
      <div class="doctor-card" style="padding:0.7rem 0;">
        <label style="display:flex; align-items:center; gap:0.5rem; margin:0; min-width:110px;">
          <input type="checkbox" style="width:auto; margin:0;" data-day="${idx}" class="day-enable" ${enabled ? 'checked' : ''}>
          ${label}
        </label>
        <div style="display:flex; gap:0.4rem; align-items:center;">
          <input type="time" class="day-start" data-day="${idx}" value="${slot ? slot.start_time.slice(0, 5) : '09:00'}" style="width:110px; margin:0;">
          <span class="helper-text">to</span>
          <input type="time" class="day-end" data-day="${idx}" value="${slot ? slot.end_time.slice(0, 5) : '13:00'}" style="width:110px; margin:0;">
        </div>
      </div>
    `;
  }).join('');
}

async function loadAvailability() {
  try {
    const { availability } = await Api.getMyDoctorProfile();
    renderAvailabilityEditor(availability);
  } catch (err) {
    showToast(`Couldn't load availability: ${err.message}`, true);
    renderAvailabilityEditor([]);
  }
}

document.getElementById('save-availability-btn').addEventListener('click', async () => {
  const btn = document.getElementById('save-availability-btn');
  const slots = [];
  document.querySelectorAll('.day-enable:checked').forEach((cb) => {
    const day = cb.dataset.day;
    const start = document.querySelector(`.day-start[data-day="${day}"]`).value;
    const end = document.querySelector(`.day-end[data-day="${day}"]`).value;
    slots.push({ dayOfWeek: parseInt(day, 10), startTime: `${start}:00`, endTime: `${end}:00`, slotDurationMinutes: 30 });
  });

  btn.disabled = true;
  btn.textContent = 'Saving…';
  try {
    await Api.setAvailability(slots);
    showToast('Availability saved.');
  } catch (err) {
    showToast(err.message, true);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Save availability';
  }
});

async function loadAppointments() {
  const el = document.getElementById('appointments-list');
  const status = document.getElementById('status-filter').value;
  try {
    const { appointments } = await Api.doctorAppointments(status ? { status } : {});
    if (appointments.length === 0) {
      el.innerHTML = `<div class="empty-state">No appointments${status ? ` with status "${status}"` : ''} yet.</div>`;
      return;
    }
    el.innerHTML = appointments.map((a) => `
      <div class="appt-row">
        <div class="appt-date">${formatDate(a.appointment_date)}<br>${formatTime(a.start_time)}</div>
        <div>
          <strong>${escapeHtml(a.patient_name)}</strong>
          <br><span class="badge badge-${a.status}">${a.status.replace('_', ' ')}</span>
          ${a.reason ? `<p class="helper-text" style="margin:0.3rem 0 0;">${escapeHtml(a.reason)}</p>` : ''}
        </div>
        <div class="appt-actions">
          ${actionButtonsFor(a)}
        </div>
      </div>
    `).join('');
  } catch (err) {
    el.innerHTML = `<div class="empty-state">Couldn't load appointments: ${escapeHtml(err.message)}</div>`;
  }
}

function actionButtonsFor(a) {
  if (a.status === 'pending') {
    return `
      <button class="btn btn-primary btn-sm" onclick="setStatus(${a.id}, 'confirmed')">Confirm</button>
      <button class="btn btn-danger btn-sm" onclick="setStatus(${a.id}, 'cancelled')">Decline</button>
    `;
  }
  if (a.status === 'confirmed') {
    return `
      <button class="btn btn-primary btn-sm" onclick="setStatus(${a.id}, 'completed')">Mark done</button>
      <button class="btn btn-ghost btn-sm" onclick="setStatus(${a.id}, 'no_show')">No-show</button>
      <button class="btn btn-danger btn-sm" onclick="setStatus(${a.id}, 'cancelled')">Cancel</button>
    `;
  }
  return '';
}

window.setStatus = async function setStatus(id, status) {
  let notes;
  if (status === 'completed') {
    notes = prompt('Add visit notes (optional):') || undefined;
  }
  try {
    await Api.updateAppointmentStatus(id, status, notes);
    showToast('Appointment updated.');
    loadAppointments();
  } catch (err) {
    showToast(err.message, true);
  }
};

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str || '';
  return div.innerHTML;
}
