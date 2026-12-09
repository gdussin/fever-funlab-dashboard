// =========================================================
// JSON DATA CONNECTION - DO NOT REMOVE
// This dashboard dynamically loads current-board.json.
// Dashboard values must not be hard-coded.
// =========================================================
const URL = './current-board.json';

/* =========================================================
   CONFIGURATION AND CONSTANTS
   Completed statuses and chart colours
========================================================= */
const DONE = ['5. Live (Funlab Review)', '6. Verified & Communicated'];
const COL = ['#ff2f92', '#2457ff', '#ffd400', '#7b2cff', '#00a878', '#c8ff00'];
const MILESTONE_ORDER = ['Hypercare', 'AU Rollout', 'USA Rollout'];
const MILESTONE_TIMELINES = {
    'Hypercare': [
        { label: 'Sign-off', date: '2026-12-21', displayDate: '21 Dec' }
    ],
    'AU Rollout': [
        { label: 'Go/No Go', date: '2027-01-18', displayDate: '18 Jan' },
        { label: 'Go Live', date: '2027-02-04', displayDate: '4 Feb' }
    ],
    'USA Rollout': [
        { label: 'UAT', date: '2027-02-04', displayDate: '4–17 Feb' },
        { label: 'Go/No Go', date: '2027-02-18', displayDate: '18 Feb' },
        { label: 'Go Live', date: '2027-03-09', displayDate: '9 Mar' }
    ]
};

/* =========================================================
   DASHBOARD DATA
   Current board data, prepared cards, list order, and active filters
========================================================= */
let D, C = [], ORDER = [], ss = [], ts = [], ys = [], milestoneStatusFilters = [];
let fileLastModified = null;
let labelsById = {};
let listsById = {};
let listOrderById = {};
let explorerCards = [];
const ticketExplorer = {
    rules: [],
    search: '',
    sort: 'ticket',
    sortDirection: 'asc'
};

const esc = s =>
    String(s || '').replace(/[&<>"']/g, m => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    }[m]));

/* =========================================================
   TRELLO HELPER FUNCTIONS
   Read milestone, stream, ticket-type labels, and priority metadata
========================================================= */
function labels(c, p) {
    return (c.labels || [])
        .map(x => (x.name || '').match(new RegExp('^' + p + '\\s*[|:]\\s*(.+)$', 'i')))
        .filter(Boolean)
        .map(x => x[1].trim());
}

function priority(c) {
    for (const x of c.pluginData || []) {
        try {
            let z = JSON.parse(x.value || '{}');
            if (z.priority) return z.priority[0].toUpperCase() + z.priority.slice(1);
        } catch { }
    }
    return 'Missing';
}

/* =========================================================
   DATA PREPARATION
   Convert the Trello board response into dashboard ticket data
========================================================= */
function prep(d, lastModified) {
    D = d;
    fileLastModified = lastModified ? new Date(lastModified) : null;
    labelsById = Object.fromEntries((d.labels || []).map(label => [label.id, label]));
    listsById = Object.fromEntries((d.lists || []).map(list => [list.id, list]));
    listOrderById = Object.fromEntries(
        (d.lists || []).filter(list => !list.closed).map((list, index) => [list.id, index])
    );
    let L = Object.fromEntries((d.lists || []).map(x => [x.id, x.name]));
    ORDER = (d.lists || []).filter(x => !x.closed).map(x => x.name);
    C = (d.cards || [])
        .filter(c => !c.closed && !c.isTemplate)
        .map(c => ({
            name: c.name,
            url: c.url || c.shortUrl,
            status: L[c.idList] || 'Unknown',
            m: labels(c, 'M'),
            s: labels(c, 'S'),
            t: labels(c, 'T'),
            priority: priority(c),
            owners: c.idMembers || []
        }));

    explorerCards = (d.cards || [])
        .filter(card => !card.closed && !card.isTemplate)
        .filter(card => {
            const list = listsById[card.idList];
            return list && !list.closed;
        })
        .map(card => {
            const resolvedLabels = (card.idLabels || [])
                .map(id => labelsById[id])
                .filter(Boolean);
            const labelsInCategory = prefix => resolvedLabels
                .filter(label => new RegExp('^' + prefix + '\\s*[|:]', 'i').test(label.name || ''))
                .map(label => ({ id: label.id, name: label.name, color: label.color }));

            return {
                name: card.name || '',
                url: card.url || card.shortUrl || '',
                idList: card.idList,
                listName: listsById[card.idList]?.name || 'Unknown',
                milestoneLabels: labelsInCategory('M'),
                typeLabels: labelsInCategory('T'),
                streamLabels: labelsInCategory('S'),
                priority: priority(card) === 'Missing' ? 'Not set' : priority(card)
            };
        });

    render();
}

/* =========================================================
   TICKET TYPE LOGIC
   Normalize ticket types and manage the type filter chips
========================================================= */
function typeName(x) {
    let v = String(x || '').trim();
    if (/hyper.?care/i.test(v)) return 'Hypercare';
    if (/^bug$/i.test(v)) return 'Bug';
    if (/feature/i.test(v)) return 'Feature';
    if (/optimi[sz]ation/i.test(v)) return 'Optimization';
    return v || 'Missing';
}

function types(c) {
    return c.t && c.t.length ? [...new Set(c.t.map(typeName))] : ['Missing'];
}

function toggleType(v) {
    if (v === 'All') {
        ys.splice(0);
    } else {
        let i = ys.indexOf(v);
        i < 0 ? ys.push(v) : ys.splice(i, 1);
    }
    render();
}

function typeChips() {
    let a = ['All', 'Hypercare', 'Bug', 'Feature', 'Optimization'];
    return '<div class="chips">' + a.map(x =>
        `<button class="chip ${(x === 'All' && !ys.length) || ys.includes(x) ? 'on' : ''}" onclick="toggleType('${x}')">${x}</button>`
    ).join('') + '</div>';
}

/* =========================================================
   MILESTONE LOGIC
   Identify BAU and available milestones
========================================================= */
const bau = c => !c.m.length || c.m.some(x => /BAU/i.test(x));
const ms = () => [...new Set(C.flatMap(c => c.m).filter(x => !/BAU/i.test(x)))].sort((a, b) => {
    const aOrder = MILESTONE_ORDER.indexOf(a);
    const bOrder = MILESTONE_ORDER.indexOf(b);
    return (aOrder < 0 ? MILESTONE_ORDER.length : aOrder)
        - (bOrder < 0 ? MILESTONE_ORDER.length : bOrder)
        || a.localeCompare(b);
});

/* =========================================================
   FILTERS
   Match tickets to selected milestones and update filter chips
========================================================= */
function match(c, a) {
    return !a.length || a.some(x => x === 'BAU' ? bau(c) : c.m.includes(x));
}

function toggle(k, v) {
    let a = k === 's' ? ss : ts;
    if (v === 'All') {
        a.splice(0);
    } else {
        let i = a.indexOf(v);
        i < 0 ? a.push(v) : a.splice(i, 1);
    }
    render();
}

function chips(k, a) {
    return '<div class="chips">' + ['All', ...ms(), 'BAU'].map(x =>
        `<button class="chip ${(x === 'All' && !a.length) || a.includes(x) ? 'on' : ''}" onclick="toggle('${k}','${esc(x)}')">${esc(x)}</button>`
    ).join('') + '</div>';
}

function toggleMilestoneStatus(status) {
    if (status === 'All') {
        milestoneStatusFilters.splice(0);
    } else {
        const index = milestoneStatusFilters.indexOf(status);
        index < 0
            ? milestoneStatusFilters.push(status)
            : milestoneStatusFilters.splice(index, 1);
    }
    render();
}

function milestoneTicketsChart() {
    const statuses = [...new Set([...ORDER, ...C.map(card => card.status)])];
    const milestones = [...ms(), 'BAU'];
    const filteredTickets = C.filter(card =>
        !milestoneStatusFilters.length || milestoneStatusFilters.includes(card.status)
    );
    const counts = milestones.map(milestone =>
        filteredTickets.filter(card =>
            milestone === 'BAU' ? bau(card) : card.m.includes(milestone)
        )
    );
    const maxCount = Math.max(1, ...counts.map(tickets => tickets.length));
    const filterButtons = ['All', ...statuses].map(status => {
        const selected = status === 'All'
            ? !milestoneStatusFilters.length
            : milestoneStatusFilters.includes(status);
        return `<button type="button" class="chip${selected ? ' on' : ''}" data-status="${esc(status)}" onclick="toggleMilestoneStatus(this.dataset.status)">${esc(status)}</button>`;
    }).join('');
    const rows = counts.map((tickets, index) => {
        const width = 100 * tickets.length / maxCount;
        const color = COL[index % COL.length];
        const ticketList = tickets.length
            ? `<details class="milestone-ticket-details">
                <summary><span>View tickets</span><span class="pill">${tickets.length}</span></summary>
                ${tickets.map(card => `<div><a href="${esc(card.url)}" target="_blank" rel="noopener noreferrer">${esc(card.name)}</a></div>`).join('')}
            </details>`
            : '';
        return `<div class="milestone-ticket-row">
            <div class="bar"><span>${esc(milestones[index])}</span><div class="track"><div class="fill" style="width:${width}%;background:${color}"></div></div><b>${tickets.length}</b></div>
            ${ticketList}
        </div>`;
    }).join('');

    return `<section class="milestone-chart">
        <h2>Tickets by Milestone</h2>
        <p class="muted">Ticket counts by milestone · select one or more statuses.</p>
        <div class="chips milestone-status-filters" role="group" aria-label="Filter tickets by status">${filterButtons}</div>
        <div class="milestone-ticket-chart">${rows}</div>
    </section>`;
}

/* =========================================================
   CHARTS / BAR RENDERING
   Build colored bars for ticket counts by category
========================================================= */
function bars(a, ord) {
    let ks = ord ? ord.filter(x => a.includes(x)) : [...new Set(a)].sort();
    let mx = Math.max(1, ...ks.map(k => a.filter(x => x === k).length));

    return ks.map((k, i) => {
        let n = a.filter(x => x === k).length;
        return `<div class="bar"><span>${esc(k)}</span><div class="track"><div class="fill" style="width:${100 * n / mx}%;background:${COL[i % COL.length]}"></div></div><b>${n}</b></div>`;
    }).join('');
}

/* =========================================================
   MILESTONE CARD RENDERING
   Create each milestone's progress and risk summary card
========================================================= */
function sydneyToday() {
    const parts = new Intl.DateTimeFormat('en-AU', {
        timeZone: 'Australia/Sydney',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).formatToParts(new Date());
    const date = Object.fromEntries(parts.map(part => [part.type, part.value]));
    return Date.UTC(Number(date.year), Number(date.month) - 1, Number(date.day));
}

function milestoneDaysLeft(date, today = sydneyToday()) {
    const days = (Date.parse(`${date}T00:00:00Z`) - today) / 86400000;
    if (days < 0) return 'Passed';
    return `${days} ${days === 1 ? 'day' : 'days'} left`;
}

function updateMilestoneDays() {
    const today = sydneyToday();

    app.querySelectorAll('[data-milestone-date]').forEach(element => {
        element.textContent = milestoneDaysLeft(element.getAttribute('data-milestone-date'), today);
    });
}

function updateMissingOwnerActions() {
    const section = [...app.querySelectorAll('details.issue')].find(details =>
        details.querySelector('summary span').textContent === 'Missing Owner'
    );
    const cards = C.filter(card => !DONE.includes(card.status) && !card.owners.length);

    section.querySelector('.pill').textContent = cards.length;
    section.querySelectorAll('div').forEach(row => row.remove());
    section.insertAdjacentHTML('beforeend', cards.map(card =>
        `<div><a href="${esc(card.url)}" target="_blank">${esc(card.name)}</a><a href="${esc(card.url)}" target="_blank" style="float:right">Open in Trello ↗</a></div>`
    ).join(''));
}

function updateMatrixTotals(headingText) {
    const heading = [...app.querySelectorAll('h2')].find(element =>
        element.textContent === headingText
    );
    const table = heading && heading.parentElement.querySelector('.heat table');
    if (!table) throw new Error(`${headingText} table was not found`);

    const header = table.rows[0];
    const totals = Array.from({ length: header.cells.length - 1 }, () => 0);

    [...table.rows].slice(1).forEach(row => {
        const rowTotal = [...row.cells].slice(1).reduce((sum, cell, index) => {
            const count = Number(cell.textContent);
            totals[index] += count;
            return sum + count;
        }, 0);

        const totalCell = document.createElement('td');
        totalCell.textContent = String(rowTotal);
        row.appendChild(totalCell);
    });

    const totalHeading = document.createElement('th');
    totalHeading.textContent = 'Total';
    header.appendChild(totalHeading);

    const totalRow = document.createElement('tr');
    const totalLabel = document.createElement('th');
    totalLabel.textContent = 'Total';
    totalRow.appendChild(totalLabel);
    totals.forEach(total => {
        const cell = document.createElement('td');
        cell.textContent = String(total);
        totalRow.appendChild(cell);
    });
    const grandTotal = document.createElement('td');
    grandTotal.textContent = String(totals.reduce((sum, total) => sum + total, 0));
    totalRow.appendChild(grandTotal);
    table.appendChild(totalRow);
}

function card(n, a, b = false) {
    const todo = a.filter(c =>
        ['1. Incoming', '2. To Review', '3. Backlog'].includes(c.status)
    ).length;
    const inProgress = a.filter(c => c.status === '4. In Progress').length;
    const done = a.filter(c => DONE.includes(c.status)).length;
    const other = a.length - todo - inProgress - done;
    const progress = a.length ? Math.round(done / a.length * 100) : 0;
    const groups = [
        { label: 'To Do', className: 'todo', count: todo },
        { label: 'In Progress', className: 'in-progress', count: inProgress },
        { label: 'Done', className: 'done', count: done },
        ...(other ? [{ label: 'Other', className: 'other', count: other }] : [])
    ];
    const barLabel = groups.map(group => `${group.label}: ${group.count}`).join(', ');
    const progressBar = groups.filter(group => group.count).map(group =>
        `<i class="${group.className}" style="width:${group.count / a.length * 100}%" aria-hidden="true"></i>`
    ).join('');
    const progressLegend = groups.map(group =>
        `<span><i class="${group.className}" aria-hidden="true"></i>${group.label}</span>`
    ).join('');
    const remaining = a.length - done;
    const timeline = MILESTONE_TIMELINES[n];

    return `<article class="box mile ${b ? 'bau' : ''}"><div class="head"><h3>${esc(n)}</h3></div><div class="score">${progress}%</div><div class="muted">tickets done</div><div class="progress" role="img" aria-label="${esc(barLabel)}">${progressBar}</div><div class="progress-legend">${progressLegend}</div>${timeline ? `<div class="milestone-dates">${timeline.map(({ label, date, displayDate }) => `<div><span>${esc(label)}</span><span class="milestone-date"><b>${esc(displayDate)}</b><span class="milestone-days" data-milestone-date="${esc(date)}">${milestoneDaysLeft(date)}</span></span></div>`).join('')}</div>` : ''}<div class="mini ${timeline ? 'mini-progress' : ''}"><div><b>${a.length}</b>Total</div><div><b>${remaining}</b>Remaining</div></div></article>`;
}

/* =========================================================
   MAIN DASHBOARD RENDERING
   Display the dashboard sections using the loaded board data
========================================================= */
/* =========================================================
   RISK CALCULATIONS
   Calculate progress, open work, and risk totals
========================================================= */
/* =========================================================
   DATA QUALITY CHECKS
   Identify missing ticket details for the data quality section
========================================================= */
function render() { let complete = C.filter(c => DONE.includes(c.status)).length, crit = C.filter(c => c.priority === 'Critical' && !DONE.includes(c.status)).length, mil = ms(), rows = [...mil, 'BAU'], ps = ['Critical', 'High', 'Medium', 'Low'], open = C.filter(c => !DONE.includes(c.status)), excluded = open.filter(c => !c.m.length || c.priority === 'Missing').length, mat = rows.map(r => ps.map(p => open.filter(c => (r === 'BAU' ? bau(c) : c.m.includes(r)) && c.priority === p).length)), mx = Math.max(1, ...mat.flat()); document.getElementById('subtitle').textContent = (D.name || 'Trello board') + ' · ' + C.length + ' active tickets'; document.getElementById('updated').textContent = 'Last updated: ' + new Date(D.dateLastActivity || Date.now()).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }); let checks = [['Missing Milestone', c => !c.m.length], ['Missing Stream', c => !c.s.length], ['Missing Type', c => !c.t.length], ['Missing Priority', c => c.priority === 'Missing'], ['Missing Owner', c => !c.owners.length], ['Multiple Types', c => c.t.length > 1], ['Multiple Milestones', c => c.m.length > 1]]; app.innerHTML = `<section class="summary"><div class="box metric"><b>${C.length}</b><span>Active tickets</span></div><div class="box metric"><b>${C.length - complete}</b><span>Remaining</span></div><div class="box metric"><b>${crit}</b><span>Critical open</span></div></section><section class="cards">${mil.map(m => card(m, C.filter(c => c.m.includes(m)))).join('')}${card('BAU Operations', C.filter(bau), true)}</section><section class="box" style="margin-top:18px"><div class="head"><div><h2>What kind of work remains?</h2><p class="muted">Open tickets by Ticket Type · use the filters to focus the work mix.</p></div><span class="pill high">${open.filter(c => types(c).includes('Hypercare')).length} Hypercare open</span></div>${typeChips()}${bars(open.filter(c => (!ys.length || types(c).some(t => ys.includes(t)))).flatMap(c => types(c).filter(t => t !== 'Missing')))}<h2 style="margin-top:22px">Ticket Type by milestone</h2><div class="heat"><table><tr><th></th>${['Hypercare', 'Bug', 'Feature', 'Optimization'].map(t => `<th>${t}</th>`).join('')}</tr>${rows.map(r => `<tr><th>${esc(r)}</th>${['Hypercare', 'Bug', 'Feature', 'Optimization'].map((t, i) => `<td style="background:${['#ff2f92', '#ef3340', '#2457ff', '#c8ff00'][i]};color:${i === 3 ? '#111' : '#fff'}">${open.filter(c => (r === 'BAU' ? bau(c) : c.m.includes(r)) && types(c).includes(t)).length}</td>`).join('')}</tr>`).join('')}</table></div></section><div class="grid"><section class="box"><h2>Where is the work?</h2><p class="muted">Select one or more milestones.</p>${chips('s', ss)}${bars(C.filter(c => match(c, ss)).flatMap(c => c.s.length ? c.s : ['Missing']))}</section><section class="box"><h2>Where is the work in the process?</h2><p class="muted">Status follows Trello list order.</p>${chips('t', ts)}${bars(C.filter(c => match(c, ts)).map(c => c.status), ORDER)}</section></div><section class="box" style="margin-top:16px"><h2>Delivery risk by milestone</h2><p class="muted">Open work only · milestone × priority.</p><p class="muted">${excluded} ${excluded === 1 ? 'ticket' : 'tickets'} excluded due to missing fields.</p><div class="heat"><table><tr><th></th>${ps.map(p => `<th>${p}</th>`).join('')}</tr>${rows.map((r, i) => `<tr><th>${r}</th>${ps.map((p, j) => { let n = mat[i][j], a = .12 + .78 * n / mx, col = p === 'Critical' ? `rgba(255,47,146,${a})` : p === 'High' ? `rgba(255,212,0,${a})` : `rgba(36,87,255,${a})`; return `<td style="background:${col}">${n}</td>` }).join('')}</tr>`).join('')}</table></div></section><section class="box" style="margin-top:16px"><h2>Data quality actions</h2><p class="muted">Open affected cards directly in Trello.</p>${checks.map(([n, f]) => { let a = C.filter(f); return `<details class="issue"><summary><span>${n}</span><span class="pill">${a.length}</span></summary>${a.map(c => `<div class="multi-value-highlight"><a href="${esc(c.url)}" target="_blank">${esc(c.name)}</a><a href="${esc(c.url)}" target="_blank" style="float:right">Open in Trello ↗</a></div>`).join('')}</details>` }).join('')}</section>` }

/* =========================================================
   JSON LOADING
   Fetch the latest board data when the page loads or is refreshed
========================================================= */
const renderDashboard = render;
render = function () {
    renderDashboard();
    const activeTickets = C.filter(card => !DONE.includes(card.status)).length;
    const hypercareTickets = C.filter(card => card.m.includes('Hypercare')).length;
    document.getElementById('subtitle').textContent =
        `${D.name || 'Trello board'} · ${activeTickets} active tickets`;
    app.querySelector('.summary').innerHTML = `
        <div class="box metric"><b>${activeTickets}</b><span>Active Tickets</span></div>
        <div class="box metric"><b>${hypercareTickets}</b><span>Hypercare tickets</span></div>`;
    updateMatrixTotals('Ticket Type by milestone');
    updateMatrixTotals('Delivery risk by milestone');
    updateMilestoneDays();
    updateMissingOwnerActions();

    const updatedAt = fileLastModified && !Number.isNaN(fileLastModified.getTime())
        ? new Intl.DateTimeFormat('en-AU', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
            timeZone: 'Australia/Sydney',
            timeZoneName: 'short'
        }).format(fileLastModified)
        : 'timestamp unavailable';
    document.getElementById('updated').textContent = 'Data last updated: ' + updatedAt;

    const sections = [...app.querySelectorAll('section.box')];
    const headingRenames = new Map([
        ['What kind of work remains?', 'Tickets by Type'],
        ['Where is the work?', 'Tickets by Stream'],
        ['Where is the work in the process?', 'Tickets by Status'],
        ['Delivery risk by milestone', 'Priority by Milestone'],
        ['Data quality actions', 'Tickets Missing Details']
    ]);

    sections.forEach(section => {
        const heading = section.querySelector('h2');
        if (heading && headingRenames.has(heading.textContent)) {
            heading.textContent = headingRenames.get(heading.textContent);
        }

        const description = section.querySelector('p.muted');
        if (description && description.textContent === 'Open work only · milestone × priority.') {
            description.textContent = 'Open work only';
        }
        if (description && description.textContent === 'Open affected cards directly in Trello.') {
            description.textContent = 'Funlab to update card details.';
        }
    });

    const prioritySection = sections.find(section =>
        section.querySelector('h2')?.textContent === 'Priority by Milestone'
    );
    const priorityExclusion = prioritySection &&
        [...prioritySection.querySelectorAll('p.muted')].find(paragraph =>
            paragraph.textContent.includes('excluded due to missing fields')
        );
    if (priorityExclusion) priorityExclusion.classList.add('missing-exclusion');

    const openTickets = C.filter(card => !DONE.includes(card.status));
    app.querySelectorAll('details.issue').forEach(detail => {
        const label = detail.querySelector('summary span')?.textContent || '';
        if (!label.startsWith('Multiple')) {
            detail.querySelectorAll('.multi-value-highlight').forEach(row => {
                row.classList.remove('multi-value-highlight');
            });
        }
    });
    const addMissingLine = (headingText, count, field) => {
        const heading = [...app.querySelectorAll('h2')].find(element =>
            element.textContent === headingText
        );
        if (!heading) return;

        const existing = heading.nextElementSibling;
        if (existing && existing.classList.contains('missing-exclusion')) {
            existing.remove();
        }

        const line = document.createElement('p');
        line.className = 'muted missing-exclusion';
        line.innerHTML = `<b>${count}</b> ${count === 1 ? 'ticket' : 'tickets'} excluded due to missing ${esc(field)} data.`;
        heading.insertAdjacentElement('afterend', line);
    };

    addMissingLine(
        'Tickets by Type',
        openTickets.filter(card => !card.t.length).length,
        'ticket type'
    );
    addMissingLine(
        'Ticket Type by milestone',
        openTickets.filter(card => !card.t.length).length,
        'ticket type'
    );
    addMissingLine(
        'Tickets by Stream',
        openTickets.filter(card => !card.s.length).length,
        'stream'
    );
    addMissingLine(
        'Tickets by Status',
        openTickets.filter(card => card.status === 'Unknown').length,
        'status'
    );

    const riskSection = sections.find(section => {
        const heading = section.querySelector('h2');
        return heading && heading.textContent === 'Priority by Milestone';
    });

    const milestoneCards = app.querySelector('.cards');
    setupTicketExplorer();

    const summarySection = app.querySelector('.summary');
    const typeSection = sections.find(section =>
        section.querySelector('h2')?.textContent === 'Tickets by Type'
    );
    const streamStatusSection = app.querySelector('.grid');
    const actionDetailsSection = sections.find(section =>
        section.querySelector('h2')?.textContent === 'Tickets Missing Details'
    );
    const ticketExplorerSection = app.querySelector('#ticket-explorer');
    const milestoneCharts = document.createElement('section');
    milestoneCharts.className = 'box milestone-charts';
    riskSection.classList.remove('box');
    riskSection.classList.add('milestone-chart');
    riskSection.removeAttribute('style');
    const ticketByMilestoneChart = document.createElement('div');
    ticketByMilestoneChart.innerHTML = milestoneTicketsChart();
    milestoneCharts.append(ticketByMilestoneChart.firstElementChild, riskSection);

    const groupedNodes = [
        summarySection,
        milestoneCards,
        milestoneCharts,
        typeSection,
        streamStatusSection,
        actionDetailsSection,
        ticketExplorerSection
    ];
    if (groupedNodes.some(node => !node)) {
        throw new Error('One or more dashboard sections could not be organized');
    }

    const makeDashboardSection = (id, title, content) => {
        const section = document.createElement('section');
        section.id = id;
        section.className = 'dashboard-section';
        const heading = document.createElement('h2');
        heading.id = `${id}-title`;
        heading.className = 'dashboard-section-title';
        heading.textContent = title;
        section.setAttribute('aria-labelledby', heading.id);
        section.appendChild(heading);
        content.forEach(node => section.appendChild(node));
        return section;
    };

    ticketExplorerSection.querySelector('.ticket-explorer-head h2').textContent =
        'Search and filter tickets';

    const knownNodes = new Set(groupedNodes);
    const actionCentreContent = [
        actionDetailsSection,
        ...[...app.children].filter(node => !knownNodes.has(node))
    ];
    const dashboardSections = [
        makeDashboardSection('overview', 'Overview', [summarySection, milestoneCards]),
        makeDashboardSection('milestones', 'Milestones', [milestoneCharts]),
        makeDashboardSection('delivery-explorer', 'Delivery Explorer', [
            typeSection,
            streamStatusSection
        ]),
        makeDashboardSection('ticket-explorer-section', 'Ticket Explorer', [
            ticketExplorerSection
        ]),
        makeDashboardSection('action-centre', 'Action Centre', actionCentreContent)
    ];
    app.replaceChildren(...dashboardSections);
};

/* =========================================================
   TICKET EXPLORER
   Compact multi-select filters and a searchable Trello card table
========================================================= */
function explorerLabelOptions(prefix) {
    const key = prefix.toLowerCase();
    const property = key === 'm' ? 'milestoneLabels'
        : key === 't' ? 'typeLabels'
            : 'streamLabels';
    return [...new Map(explorerCards.flatMap(card =>
        card[property].map(label => [label.id, label])
    )).values()].sort((a, b) => a.name.localeCompare(b.name));
}

function explorerPriorityOptions() {
    return [...new Set(explorerCards.map(card => card.priority))]
        .sort((a, b) => {
            const rank = { Critical: 0, High: 1, Medium: 2, Low: 3, 'Not set': 4 };
            return (rank[a] ?? 5) - (rank[b] ?? 5) || a.localeCompare(b);
        });
}

function trelloLabelStyle(color) {
    const palette = {
        green: 'var(--green)',
        yellow: 'var(--yellow)',
        orange: '#ff9f1c',
        orange_dark: '#c85a00',
        red: 'var(--red)',
        red_dark: '#a90020',
        purple: 'var(--purple)',
        purple_dark: '#4a1498',
        blue: 'var(--blue)',
        sky: '#63b5ff',
        sky_light: '#b9dcff',
        lime: 'var(--lime)',
        pink: 'var(--pink)',
        black: 'var(--ink)',
        yellow_dark: '#b68a00',
        purple_light: '#bda4ff',
        green_dark: '#006b50'
    };
    const background = palette[color] || '#eee';
    const isLight = ['yellow', 'sky', 'sky_light', 'lime', 'yellow_dark', 'orange', 'purple_light', 'green'].includes(color);
    return `background:${background};color:${isLight ? 'var(--ink)' : '#fff'}`;
}

function ticketRuleOptions(field) {
    if (field === 'milestone') return explorerLabelOptions('M');
    if (field === 'type') return explorerLabelOptions('T');
    if (field === 'stream') return explorerLabelOptions('S');
    if (field === 'priority') return explorerPriorityOptions().map(name => ({ id: name, name }));
    if (field === 'list') {
        return (D.lists || []).filter(list => !list.closed).map(list => ({ id: list.id, name: list.name }));
    }
    return [];
}

function ticketRuleValues(card, field) {
    if (field === 'milestone') return card.milestoneLabels.map(label => label.id);
    if (field === 'type') return card.typeLabels.map(label => label.id);
    if (field === 'stream') return card.streamLabels.map(label => label.id);
    if (field === 'priority') return [card.priority];
    if (field === 'list') return [card.idList];
    return [];
}

function addTicketRule() {
    ticketExplorer.rules.push({ field: 'milestone', operator: 'any', values: [] });
    setupTicketExplorer();
}

function removeTicketRule(index) {
    ticketExplorer.rules.splice(index, 1);
    setupTicketExplorer();
}

function changeTicketRuleField(index, field) {
    ticketExplorer.rules[index] = { field, operator: 'any', values: [] };
    setupTicketExplorer();
}

function changeTicketRuleOperator(index, operator) {
    ticketExplorer.rules[index].operator = operator;
    updateTicketExplorer();
}

function toggleTicketRuleValue(index, value, checked) {
    const rule = ticketExplorer.rules[index];
    if (checked && !rule.values.includes(value)) rule.values.push(value);
    if (!checked) rule.values = rule.values.filter(selected => selected !== value);
    renderTicketRules();
    updateTicketExplorer();
}

function selectAllTicketRuleValues(index) {
    const rule = ticketExplorer.rules[index];
    rule.values = ticketRuleOptions(rule.field).map(option => option.id);
    renderTicketRules();
    updateTicketExplorer();
}

function removeTicketRuleValue(index, value) {
    toggleTicketRuleValue(index, value, false);
}

function clearTicketExplorer() {
    ticketExplorer.rules = [];
    ticketExplorer.search = '';
    ticketExplorer.sort = 'ticket';
    ticketExplorer.sortDirection = 'asc';
    setupTicketExplorer();
}

function setupTicketExplorer() {
    if (!document.querySelector('#ticket-explorer')) {
        app.insertAdjacentHTML('beforeend', `
        <details class="box ticket-explorer" id="ticket-explorer">
            <summary class="head ticket-explorer-head">
                <div>
                    <h2>Ticket Explorer</h2>
                    <p class="muted">Filter every active Trello card in the current roadmap.</p>
                </div>
            </summary>
            <div class="ticket-search-sort">
                <label class="ticket-search">
                    <span>Search tickets</span>
                    <input type="search" id="ticket-search-input" placeholder="Search by ticket name" value="${esc(ticketExplorer.search)}">
                </label>
                <label class="ticket-sort">
                    <span>Sort by</span>
                    <select id="ticket-sort-select">
                        <option value="ticket">Ticket name</option>
                        <option value="milestone">Milestone</option>
                        <option value="type">Type</option>
                        <option value="stream">Stream</option>
                        <option value="priority">Priority</option>
                        <option value="list">List</option>
                    </select>
                </label>
            </div>
            <div class="ticket-rule-builder">
                <div class="ticket-rule-heading">
                    <h3>Filter rules</h3>
                    <button type="button" class="ticket-clear" id="ticket-clear-all">Clear all</button>
                </div>
                <div id="ticket-rule-rows"></div>
                <button type="button" class="ticket-add-rule" id="ticket-add-rule">+ Add rule</button>
            </div>
            <div class="ticket-count" id="ticket-count"></div>
            <div class="ticket-results" id="ticket-results"></div>
        </details>`);
    }

    const searchInput = document.querySelector('#ticket-search-input');
    searchInput.value = ticketExplorer.search;
    searchInput.oninput = event => {
        ticketExplorer.search = event.target.value;
        updateTicketExplorer();
    };
    const sortSelect = document.querySelector('#ticket-sort-select');
    sortSelect.value = ticketExplorer.sort;
    sortSelect.onchange = event => {
        ticketExplorer.sort = event.target.value;
        ticketExplorer.sortDirection = 'asc';
        updateTicketExplorer();
    };
    document.querySelector('#ticket-clear-all').onclick = clearTicketExplorer;
    document.querySelector('#ticket-add-rule').onclick = addTicketRule;
    renderTicketRules();
    updateTicketExplorer();
}

function renderTicketRules() {
    const rows = document.querySelector('#ticket-rule-rows');
    const openPickers = [...rows.querySelectorAll('.ticket-value-picker')]
        .map(picker => picker.open);
    rows.innerHTML = ticketExplorer.rules.map((rule, index) => {
        const options = ticketRuleOptions(rule.field);
        const names = new Map(options.map(option => [option.id, option.name]));
        return `<div class="ticket-rule-row">
            <span class="ticket-rule-indicator">${index === 0 ? 'WHERE' : 'AND'}</span>
            <select class="ticket-rule-field" aria-label="Rule field" onchange="changeTicketRuleField(${index}, this.value)">
                ${[['milestone', 'Milestone'], ['type', 'Type'], ['stream', 'Stream'], ['priority', 'Priority'], ['list', 'List']]
                    .map(([value, label]) => `<option value="${value}" ${rule.field === value ? 'selected' : ''}>${label}</option>`).join('')}
            </select>
            <select class="ticket-rule-operator" aria-label="Rule operator" onchange="changeTicketRuleOperator(${index}, this.value)">
                <option value="any" ${rule.operator === 'any' ? 'selected' : ''}>is any of</option>
                <option value="none" ${rule.operator === 'none' ? 'selected' : ''}>is none of</option>
            </select>
            <div class="ticket-rule-values">
                ${rule.values.map(value => `<button type="button" class="ticket-rule-pill" onclick="removeTicketRuleValue(${index}, '${esc(value)}')" aria-label="Remove ${esc(names.get(value) || value)}">
                    ${esc(names.get(value) || value)} <span aria-hidden="true">×</span>
                </button>`).join('')}
                <details class="ticket-value-picker">
                    <summary>${rule.values.length ? 'Add values' : 'Choose values'}</summary>
                    <div class="ticket-value-menu">
                        <button type="button" class="ticket-select-all" onclick="selectAllTicketRuleValues(${index})" ${options.length ? '' : 'disabled'}>Select all</button>
                        ${options.map(option => `<label>
                            <input type="checkbox" value="${esc(option.id)}" ${rule.values.includes(option.id) ? 'checked' : ''}
                                onchange="toggleTicketRuleValue(${index}, this.value, this.checked)">
                            <span>${esc(option.name)}</span>
                        </label>`).join('')}
                    </div>
                </details>
            </div>
            <button type="button" class="ticket-remove-rule" onclick="removeTicketRule(${index})" aria-label="Remove rule">×</button>
        </div>`;
    }).join('');
    if (!ticketExplorer.rules.length) {
        rows.innerHTML = '<div class="ticket-rule-empty">Choose a filter or search to show tickets.</div>';
    }
    [...rows.querySelectorAll('.ticket-value-picker')].forEach((picker, index) => {
        picker.open = openPickers[index] || false;
    });
}

function hasTicketExplorerFilters() {
    return Boolean(ticketExplorer.search.trim())
        || ticketExplorer.rules.some(rule => rule.values.length > 0);
}

function filteredExplorerCards() {
    const search = ticketExplorer.search.trim().toLowerCase();
    if (!hasTicketExplorerFilters()) return [];

    const matches = explorerCards.filter(card => {
        if (search && !card.name.toLowerCase().includes(search)) return false;
        return ticketExplorer.rules.every(rule => {
            if (!rule.values.length) return true;
            const cardValues = ticketRuleValues(card, rule.field);
            const hasMatch = rule.values.some(value => cardValues.includes(value));
            return rule.operator === 'any' ? hasMatch : !hasMatch;
        });
    });
    return matches.sort((a, b) => {
        let comparison = 0;
        if (ticketExplorer.sort === 'ticket') comparison = a.name.localeCompare(b.name);
        else if (ticketExplorer.sort === 'milestone') comparison = labelNames(a.milestoneLabels).localeCompare(labelNames(b.milestoneLabels));
        else if (ticketExplorer.sort === 'type') comparison = labelNames(a.typeLabels).localeCompare(labelNames(b.typeLabels));
        else if (ticketExplorer.sort === 'stream') comparison = labelNames(a.streamLabels).localeCompare(labelNames(b.streamLabels));
        else if (ticketExplorer.sort === 'priority') {
            const rank = { Critical: 0, High: 1, Medium: 2, Low: 3, 'Not set': 4 };
            comparison = (rank[a.priority] ?? 5) - (rank[b.priority] ?? 5);
        } else if (ticketExplorer.sort === 'list') {
            comparison = (listOrderById[a.idList] ?? 999) - (listOrderById[b.idList] ?? 999);
        }
        if (ticketExplorer.sortDirection === 'desc') comparison *= -1;
        return comparison || a.name.localeCompare(b.name);
    });
}

function ticketSortHeader(column, label) {
    const active = ticketExplorer.sort === column;
    const indicator = active
        ? (ticketExplorer.sortDirection === 'asc' ? ' ▲' : ' ▼')
        : ' ↕';
    return `<th scope="col" aria-sort="${active ? (ticketExplorer.sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}">
        <button type="button" class="ticket-sort-header${active ? ' active' : ''}" onclick="sortTicketExplorer('${column}')">
            ${esc(label)}<span aria-hidden="true">${indicator}</span>
        </button>
    </th>`;
}

function labelNames(labels) {
    return labels.map(label => label.name).sort().join(', ');
}

function sortTicketExplorer(column) {
    if (ticketExplorer.sort === column) {
        ticketExplorer.sortDirection = ticketExplorer.sortDirection === 'asc' ? 'desc' : 'asc';
    } else {
        ticketExplorer.sort = column;
        ticketExplorer.sortDirection = 'asc';
    }

    const sortSelect = document.querySelector('#ticket-sort-select');
    if (sortSelect && sortSelect.querySelector(`option[value="${column}"]`)) {
        sortSelect.value = column;
    }
    updateTicketExplorer();
}

function labelPills(labels) {
    if (!labels.length) return '<span class="ticket-not-set">—</span>';
    return labels.map(label =>
        `<span class="ticket-label-pill" style="${trelloLabelStyle(label.color)}">${esc(label.name)}</span>`
    ).join('');
}

function updateTicketExplorer() {
    const matches = filteredExplorerCards();
    document.querySelector('#ticket-count').textContent =
        `Showing ${matches.length} of ${explorerCards.length} tickets`;

    const results = document.querySelector('#ticket-results');
    if (!hasTicketExplorerFilters()) {
        results.innerHTML = '<div class="ticket-empty">Choose a filter value or search to show tickets.</div>';
        return;
    }

    if (!matches.length) {
        results.innerHTML = '<div class="ticket-empty">No tickets match the selected filters. Remove a filter or clear all to see more tickets.</div>';
        return;
    }

    results.innerHTML = `<div class="ticket-table-wrap"><table class="ticket-table">
        <thead><tr>
            ${ticketSortHeader('ticket', 'Ticket')}
            ${ticketSortHeader('milestone', 'Milestone')}
            ${ticketSortHeader('type', 'Type')}
            ${ticketSortHeader('stream', 'Stream')}
            ${ticketSortHeader('priority', 'Priority')}
            ${ticketSortHeader('list', 'List')}
        </tr></thead>
        <tbody>${matches.map(card => `<tr>
            <td>${card.url
                ? `<a href="${esc(card.url)}" target="_blank" rel="noopener noreferrer">${esc(card.name)}</a>`
                : esc(card.name)}</td>
            <td>${labelPills(card.milestoneLabels)}</td>
            <td>${labelPills(card.typeLabels)}</td>
            <td>${labelPills(card.streamLabels)}</td>
            <td><span class="ticket-priority">${esc(card.priority)}</span></td>
            <td>${esc(card.listName)}</td>
        </tr>`).join('')}</tbody>
    </table></div>`;
}

async function load() {
    notice.style.display = 'none';
    try {
        let r = await fetch(URL + '?v=' + Date.now(), { cache: 'no-store' });
        if (!r.ok) throw Error(r.status);
        const data = await r.json();
        prep(data, r.headers.get('Last-Modified'));
    } catch (e) {
        /* =========================================================
           ERROR HANDLING
           Show the existing notice when the board cannot be loaded
        ========================================================= */
        notice.textContent = 'The permanent SharePoint JSON endpoint could not be loaded. Confirm you are signed in to SharePoint and have access to current-board.json, then select Refresh data.';
        notice.style.display = 'block';
    }
}

load();
setInterval(updateMilestoneDays, 60 * 1000);
