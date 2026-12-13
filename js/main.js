const STORAGE_KEY = 'wheel_sicluceatlux_v1';

// Default starter state if localStorage is empty
const DEFAULT_STATE = { recipes:[] };

let state = loadState();
let masterView = false;
let hideChecked = false;
let searchQuery = '';
let activeEditRecipeId = null;
let draftIngredients = [];

/* --- 1. LocalStorage & URL Hash Persistence --- */
function loadState() {
	// Check if opened via shared URL hash (#v1=...)
	if (window.location.hash.startsWith('#v1=')) {
		try {
			const encoded = window.location.hash.slice(4);
			const json = decodeURIComponent(escape(atob(encoded)));
			const parsed = JSON.parse(json);
			if (parsed && Array.isArray(parsed.recipes)) {
				localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
				history.replaceState(null, '', window.location.pathname);
				history.replaceState(null, document.title, window.location.pathname + window.location.search);
				return sanitizeState(parsed);
			}
		} catch (err) {
			console.warn('Invalid share hash:', err);
		}
	}

	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (raw) return JSON.parse(raw);
	} catch (err) {
		console.error('Failed reading localStorage:', err);
	}
	return structuredClone(DEFAULT_STATE);
}

function sanitizeState(input) {
  if (!input || typeof input !== 'object' || !Array.isArray(input.recipes)) return null;
  return {
    recipes: input.recipes.slice(0, 100).map((r) => ({
      id: String(r?.id || crypto.randomUUID()),
      name: String(r?.name || 'Untitled').slice(0, 120),
      url: safeUrl(r?.url || r?.link || ''),
      color: ['amber', 'copper', 'crimson', 'sage', 'slate'].includes(r?.color) ? r.color : 'amber',
      open: Boolean(r?.open),
      ingredients: Array.isArray(r?.ingredients) ? r.ingredients.slice(0, 300) : [],
      steps: Array.isArray(r?.steps) ? r.steps.map((s) => String(s)).slice(0, 200) : []
    })),
    generalItems: Array.isArray(input.generalItems) ? input.generalItems.slice(0, 300) : []
  };
}

function safeUrl(raw) {
  if (!raw) return '';
  try {
    const parsed = new URL(String(raw).trim());
    return (parsed.protocol === 'https:' || parsed.protocol === 'http:') ? parsed.href : '';
  } catch {
    return '';
  }
}

function saveState() {
	localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
	render();
}

/* --- 2. Normalization & Unit Aggregation --- */
function normalizeName(str) {
	return str.trim().toLowerCase().replace(/s$/, '');
}

function normalizeUnit(unit, amount) {
	const u = (unit || '').trim().toLowerCase();
	const num = parseFloat(amount) || 0;
	if (u === 'kg') return { baseUnit: 'g', baseAmount: num * 1000 };
	if (u === 'g')  return { baseUnit: 'g', baseAmount: num };
	if (u === 'l')  return { baseUnit: 'ml', baseAmount: num * 1000 };
	if (u === 'ml') return { baseUnit: 'ml', baseAmount: num };
	return { baseUnit: u, baseAmount: num };
}

function formatAmount(amount, baseUnit) {
	if (baseUnit === 'g' && amount >= 1000) return { amount: +(amount / 1000).toFixed(2), unit: 'kg' };
	if (baseUnit === 'ml' && amount >= 1000) return { amount: +(amount / 1000).toFixed(2), unit: 'L' };
	return { amount: +amount.toFixed(2), unit: baseUnit };
}

/* --- 3. Rendering Accordion & Master View --- */
function render() {
	const container = document.getElementById('main-view');
	container.innerHTML = '';

	let totalItems = 0;
	let checkedItems = 0;
	state.recipes.forEach(r => {
		r.steps = Array.isArray(r.steps) ? r.steps : []
		r.ingredients.forEach(i => {
			totalItems++;
			if (i.have) checkedItems++;
		});
	});

	const pct = totalItems ? Math.round((checkedItems / totalItems) * 100) : 0;
	document.getElementById('progress-label').textContent = `${checkedItems} / ${totalItems} (${pct}%)`;
	document.getElementById('progress-fill').style.width = `${pct}%`;
	document.getElementById('telemetry-status').textContent = `${state.recipes.length} RECIPES // ${pct}% READY`;

	if (masterView) {
		renderMasterView(container);
	} else {
		renderAccordionView(container);
	}
}

function renderAccordionView(container) {
	const q = searchQuery.toLowerCase();

	state.recipes.forEach((recipe, idx) => {
		const matchingIngs = recipe.ingredients.filter(ing => {
			if (hideChecked && ing.have) return false;
			if (!q) return true;
			return recipe.name.toLowerCase().includes(q) || ing.name.toLowerCase().includes(q);
		});

		if (q && !recipe.name.toLowerCase().includes(q) && matchingIngs.length === 0) return;

		const doneCount = recipe.ingredients.filter(i => i.have).length;
		const card = document.createElement('article');
		card.dataset.accent = recipe.color || 'amber';
		card.className = `recipe-card ${recipe.open ? 'open' : ''}`;

		const recipeUrl = recipe.url || recipe.link || '';

		card.innerHTML = `
		  <div class="recipe-header">
		    <div class="recipe-title-group">
		      <span class="chevron">▶</span>
		      <span class="recipe-name">${escapeHtml(recipe.name)}</span>
		      <span class="recipe-badge">${doneCount}/${recipe.ingredients.length}</span>
		      ${recipeUrl ? `<a class="ing-link" href="${escapeHtml(recipeUrl)}" target="_blank" rel="noopener">↗</a>` : ''}
		    </div>
		    <div class="recipe-actions">
		      <button type="button" class="btn btn-sm" data-move="-1" ${idx === 0 ? 'disabled' : ''} title="Move up">↑</button>
		      <button type="button" class="btn btn-sm" data-move="1" ${idx === state.recipes.length - 1 ? 'disabled' : ''} title="Move down">↓</button>
		      <button type="button" class="btn btn-sm btn-amber" data-edit="${recipe.id}">Edit Grid</button>
		     <button type="button" class="btn btn-sm" data-steps="${recipe.id}">Edit Steps</button>
		     <button type="button" class="btn btn-sm btn-danger" data-del="${recipe.id}">✕</button>
		      <select class="course-color-select" data-color-select="${recipe.id}" aria-label="Course color">
			<option value="amber" ${recipe.color === 'amber' ? 'selected' : ''}>Amber</option>
			<option value="copper" ${recipe.color === 'copper' ? 'selected' : ''}>Copper</option>
			<option value="crimson" ${recipe.color === 'crimson' ? 'selected' : ''}>Crimson</option>
			<option value="sage" ${recipe.color === 'sage' ? 'selected' : ''}>Sage</option>
			<option value="slate" ${recipe.color === 'slate' ? 'selected' : ''}>Slate</option>
		      </select>
		    </div>
		  </div>
		  <div class="recipe-body">
		    ${
			    matchingIngs.length === 0
				    ? `<p class="empty-hint">No visible ingredients. Click "Edit Grid" to add items.</p>`
				    : matchingIngs.map((ing) => `
			    <div class="ing-row ${ing.have ? 'checked' : ''}">
			      <input type="checkbox" class="ing-check" data-rid="${recipe.id}" data-iid="${ing.id}" ${ing.have ? 'checked' : ''} />
			      <span class="ing-name">${escapeHtml(ing.name)}</span>
			      <span class="ing-qty">${escapeHtml(ing.amount ?? '')}</span>
			      <span class="ing-unit">${escapeHtml(ing.unit ?? '')}</span>
			      ${ing.link ? `<a class="ing-link" href="${escapeHtml(ing.link)}" target="_blank" rel="noopener">↗</a>` : '<span></span>'}
			    </div>
			  `).join('')
		    }
		  </div>
		`;

		card.querySelector('[data-color-select]').addEventListener('change', (e) => {
			recipe.color = e.target.value;
			saveState();
		});


		card.querySelectorAll('[data-move]').forEach((btn) => {
			btn.addEventListener('click', () => {
				moveRecipe(idx, Number(btn.dataset.move));
			});
		});

		// Toggle accordion open/close
		card.querySelector('.recipe-header').addEventListener('click', (e) => {
			if (e.target.closest('button')) return;
			recipe.open = !recipe.open;
			saveState();
		});

		// Open modal button
		card.querySelector('[data-edit]').addEventListener('click', () => openModal(recipe.id));

		// Delete recipe button
		card.querySelector('[data-del]').addEventListener('click', () => {
			if (confirm(`Delete "${recipe.name}" and its ingredients?`)) {
				state.recipes = state.recipes.filter(r => r.id !== recipe.id);
				saveState();
			}
		});

		// Checkbox toggle
		card.querySelectorAll('.ing-check').forEach(cb => {
			cb.addEventListener('change', (e) => {
				const ing = recipe.ingredients.find(i => i.id === e.target.dataset.iid);
				if (ing) ing.have = e.target.checked;
				saveState();
			});
		});

		// edit steps
		card.querySelector('[data-steps]').addEventListener('click', (e) => {
			e.stopPropagation();
			openStepsModal(recipe.id);
		});


		container.appendChild(card);
	});
}

function moveRecipe(index, delta) {
	const targetIndex = index + delta;
	if (targetIndex < 0 || targetIndex >= state.recipes.length) return;

	const [moved] = state.recipes.splice(index, 1);
	state.recipes.splice(targetIndex, 0, moved);
	saveState();
}


function renderMasterView(container) {
	const grouped = new Map();
	const q = searchQuery.toLowerCase();

	state.recipes.forEach(recipe => {
		recipe.ingredients.forEach(ing => {
			if (!ing.name.trim()) return;
			const { baseUnit, baseAmount } = normalizeUnit(ing.unit, ing.amount);
			const key = `${normalizeName(ing.name)}__${baseUnit}`;

			if (!grouped.has(key)) {
				grouped.set(key, {
					displayName: ing.name.trim(),
					baseUnit,
					totalAmount: 0,
					allHave: true,
					link: ing.link || '',
					sources: new Set(),
					refs: []
				});
			}

			const entry = grouped.get(key);
			entry.totalAmount += baseAmount;
			if (!ing.have) entry.allHave = false;
			if (!entry.link && ing.link) entry.link = ing.link;
			entry.sources.add(recipe.name);
			entry.refs.push({ recipeId: recipe.id, ingId: ing.id });
		});
	});

	const card = document.createElement('article');
	card.className = 'recipe-card open';
	let rowsHtml = '';

	grouped.forEach((item) => {
		if (hideChecked && item.allHave) return;
		if (q && !item.displayName.toLowerCase().includes(q)) return;

		const formatted = formatAmount(item.totalAmount, item.baseUnit);
		const refData = encodeURIComponent(JSON.stringify(item.refs));

		rowsHtml += `
		  <div class="ing-row ${item.allHave ? 'checked' : ''}">
		    <input type="checkbox" class="ing-check master-check" data-refs="${refData}" ${item.allHave ? 'checked' : ''} />
		    <div>
		      <span class="ing-name">${escapeHtml(item.displayName)}</span>
		      <span class="source-tags">${[...item.sources].map(escapeHtml).join(' + ')}</span>
		    </div>
		    <span class="ing-qty">${formatted.amount || ''}</span>
		    <span class="ing-unit">${escapeHtml(formatted.unit)}</span>
		    ${item.link ? `<a class="ing-link" href="${escapeHtml(item.link)}" target="_blank" rel="noopener">↗</a>` : `<span></span>`}
		  </div>
		`;
	});

	card.innerHTML = `
		<div class="recipe-header" style="cursor:default">
		  <div class="recipe-title-group">
		    <span class="recipe-name">MASTER SUPERMARKET MANIFEST (AGGREGATED)</span>
		  </div>
		</div>
		<div class="recipe-body">
		  ${rowsHtml || `<p class="empty-hint">Nothing left to acquire.</p>`}
		</div>
	      `;

	card.querySelectorAll('.master-check').forEach(cb => {
		cb.addEventListener('change', (e) => {
			const refs = JSON.parse(decodeURIComponent(e.target.dataset.refs));
			refs.forEach(({ recipeId, ingId }) => {
				const rec = state.recipes.find(r => r.id === recipeId);
				const ing = rec?.ingredients.find(i => i.id === ingId);
				if (ing) ing.have = e.target.checked;
			});
			saveState();
		});
	});

	container.appendChild(card);
}

/* --- 4. Spreadsheet Modal Logic --- */
function openModal(recipeId) {
	const recipe = state.recipes.find(r => r.id === recipeId);
	if (!recipe) return;
	activeEditRecipeId = recipeId;
	draftIngredients = structuredClone(recipe.ingredients);
	if (draftIngredients.length === 0) addDraftRow();

	document.getElementById('modal-recipe-title').textContent = `LEDGER // ${recipe.name.toUpperCase()}`;
	document.getElementById('editor-modal').classList.add('active');
	renderModalRows();
}

function closeModal() {
	document.getElementById('editor-modal').classList.remove('active');
	activeEditRecipeId = null;
}

function closeStepsModal() {
	document.getElementById('steps-modal').classList.remove('active');
	activeEditRecipeId = null;
}

function addDraftRow() {
	draftIngredients.push({
		id: crypto.randomUUID(),
		name: '',
		amount: '',
		unit: 'g',
		link: '',
		have: false
	});
}

function renderModalRows() {
	const container = document.getElementById('sheet-rows');
	container.innerHTML = '';

	const seen = new Map();
	let hasDup = false;

	draftIngredients.forEach(item => {
		const norm = normalizeName(item.name);
		if (norm) seen.set(norm, (seen.get(norm) || 0) + 1);
	});

	draftIngredients.forEach((item, idx) => {
		const isDup = normalizeName(item.name) && seen.get(normalizeName(item.name)) > 1;
		if (isDup) hasDup = true;

		const row = document.createElement('div');
		row.className = 'sheet-row';
		row.innerHTML = `
			  <input type="checkbox" class="ing-check" ${item.have ? 'checked' : ''} />
			  <input type="text" class="sheet-input col-name ${isDup ? 'duplicate-warn' : ''}" placeholder="Ingredient name" value="${escapeHtml(item.name)}" />
			  <input type="number" step="any" class="sheet-input col-amt" placeholder="0" value="${item.amount}" />
			  <input type="text" list="unit-suggestions" class="sheet-input col-unit" placeholder="unit" value="${escapeHtml(item.unit)}" />
			  <input type="url" class="sheet-input col-link" placeholder="https://..." value="${escapeHtml(item.link)}" />
			  <button type="button" class="btn btn-sm btn-danger col-del">✕</button>
			`;

		row.querySelector('.ing-check').addEventListener('change', e => item.have = e.target.checked);
		row.querySelector('.col-name').addEventListener('input', e => {
			item.name = e.target.value;
			checkDuplicatesLive();
		});
		row.querySelector('.col-amt').addEventListener('input', e => item.amount = e.target.value);
		row.querySelector('.col-unit').addEventListener('input', e => item.unit = e.target.value);
		row.querySelector('.col-link').addEventListener('input', e => item.link = e.target.value);

		// Press Enter on last input to spawn a new row like a spreadsheet
		row.querySelector('.col-link').addEventListener('keydown', e => {
			if (e.key === 'Enter' && idx === draftIngredients.length - 1) {
				e.preventDefault();
				addDraftRow();
				renderModalRows();
				container.lastElementChild.querySelector('.col-name').focus();
			}
		});

		row.querySelector('.col-del').addEventListener('click', () => {
			draftIngredients.splice(idx, 1);
			renderModalRows();
		});

		container.appendChild(row);
	});

	document.getElementById('dup-notice').textContent = hasDup
		? '⚠ Duplicate ingredient detected in this recipe.'
		: '';
}

function checkDuplicatesLive() {
	const inputs = document.querySelectorAll('#sheet-rows .col-name');
	const counts = new Map();
	draftIngredients.forEach(i => {
		const n = normalizeName(i.name);
		if (n) counts.set(n, (counts.get(n) || 0) + 1);
	});

	let dupFound = false;
	inputs.forEach((inp, idx) => {
		const n = normalizeName(draftIngredients[idx].name);
		const isDup = n && counts.get(n) > 1;
		inp.classList.toggle('duplicate-warn', !!isDup);
		if (isDup) dupFound = true;
	});

	document.getElementById('dup-notice').textContent = dupFound
		? '⚠ Duplicate ingredient detected in this recipe.'
		: '';
}

/* --- 5. Event Listeners --- */
document.getElementById('add-recipe-form').addEventListener('submit', (e) => {
	e.preventDefault();
	const input = document.getElementById('new-recipe-input');
	const name = input.value.trim();
	if (!name) return;

	const urlInput = document.getElementById('new-recipe-url');
	const recipeUrl = urlInput.value.trim();

	const newRec = 
		{ 
			id: crypto.randomUUID(), 
			name,
			link: recipeUrl,
			open: true, 
			color: 'amber', // 'amber' | 'copper' | 'crimson' | 'sage' | 'slate'
			ingredients: []
		};

	state.recipes.push(newRec);
	input.value = '';
	saveState();
	openModal(newRec.id);
});

document.getElementById('add-row-btn').addEventListener('click', () => {
	addDraftRow();
	renderModalRows();
});

document.getElementById('save-modal-btn').addEventListener('click', () => {
	const recipe = state.recipes.find(r => r.id === activeEditRecipeId);
	if (recipe) {
		recipe.ingredients = draftIngredients.filter(i => i.name.trim() !== '');
		recipe.open = true;
		saveState();
	}
	closeModal();
});

window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

document.getElementById('search-input').addEventListener('input', (e) => {
	searchQuery = e.target.value;
	render();
});

document.getElementById('toggle-master-btn').addEventListener('click', (e) => {
	masterView = !masterView;
	e.target.classList.toggle('btn-amber', masterView);
	e.target.textContent = masterView ? 'Accordion' : 'Master View';
	render();
});

document.getElementById('hide-checked-btn').addEventListener('click', (e) => {
	hideChecked = !hideChecked;
	e.target.classList.toggle('btn-amber', hideChecked);
	render();
});

// Share via URL Hash
document.getElementById('share-btn').addEventListener('click', async () => {
	const json = JSON.stringify(state);
	const encoded = btoa(unescape(encodeURIComponent(json)));
	const shareUrl = `${window.location.origin}${window.location.pathname}#v1=${encoded}`;
	await navigator.clipboard.writeText(shareUrl);
	alert('Shareable URL hash copied to clipboard!');
});

// Export / Import JSON Backup
document.getElementById('export-btn').addEventListener('click', () => {
	const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
	const url = URL.createObjectURL(blob);
	const a = document.createElement('a');
	a.href = url;
	a.download = `christmas-wheel-${new Date().toISOString().slice(0, 10)}.json`;
	a.click();
});

document.getElementById('import-btn').addEventListener('click', () => {
	document.getElementById('import-file').click();
});

document.getElementById('import-file').addEventListener('change', (e) => {
	const file = e.target.files[0];
	if (!file) return;
	const reader = new FileReader();
	reader.onload = () => {
		try {
			const parsed = JSON.parse(reader.result);
			if (parsed && Array.isArray(parsed.recipes)) {
				state = parsed;
				saveState();
			}
		} catch {
			alert('Invalid JSON backup file.');
		}
	};
	reader.readAsText(file);
});

function escapeHtml(str) {
	return String(str ?? '')
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
}

/* --- 6. Kosmos Firmament & Telemetry Init --- */
(function initKosmos() {
	const firmament = document.getElementById('kosmos-firmament');
	for (let i = 0; i < 55; i++) {
		const star = document.createElement('div');
		star.className = 'star';
		const size = Math.random() * 2 + 1;
		star.style.width = `${size}px`;
		star.style.height = `${size}px`;
		star.style.left = `${Math.random() * 100}%`;
		star.style.top = `${Math.random() * 100}%`;
		star.style.setProperty('--min-opacity', (Math.random() * 0.25).toFixed(2));
		star.style.setProperty('--max-opacity', (Math.random() * 0.6 + 0.3).toFixed(2));
		star.style.setProperty('--duration', `${(Math.random() * 4 + 3).toFixed(1)}s`);
		star.style.setProperty('--delay', `${(Math.random() * 4).toFixed(1)}s`);
		firmament.appendChild(star);
	}

	const ticks = document.getElementById('telemetry-ticks');
	for (let i = 0; i <= 24; i++) {
		const tick = document.createElement('div');
		tick.className = i % 6 === 0 ? 'tick tick-major' : 'tick';
		ticks.appendChild(tick);
	}
})();

document.getElementById('clear-storage-btn').addEventListener('click', () => {
	const confirmed = confirm(
		'WARNING: This will permanently delete ALL recipes, general items, and checked states stored locally in this browser. Export JSON first if you want a backup. Continue?'
	);
	if (!confirmed) return;

	localStorage.removeItem(STORAGE_KEY);
	state = { steps:[], recipes: [], generalItems: [] };
	render();
});
let activeStepsRecipeId = null;
let draftSteps = [];

function openStepsModal(recipeId) {
	const recipe = state.recipes.find((r) => r.id === recipeId);
	if (!recipe) return;
	activeStepsRecipeId = recipeId;
	draftSteps = Array.isArray(recipe.steps) ? [...recipe.steps] : [];
	if (draftSteps.length === 0) draftSteps.push('');

	document.getElementById('steps-modal-title').textContent = `STEPS // ${recipe.name.toUpperCase()}`;
	document.getElementById('steps-modal').classList.add('active');
	renderStepsRows();
}

function renderStepsRows() {
	const container = document.getElementById('steps-rows');
	container.innerHTML = '';

	draftSteps.forEach((stepText, idx) => {
		const row = document.createElement('div');
		row.style.cssText = 'display:grid;grid-template-columns:28px minmax(0,1fr) 36px;gap:0.5rem;align-items:start;margin-bottom:0.55rem;';
		row.innerHTML = `
      <span style="font-family:'JetBrains Mono',monospace;color:var(--amber);padding-top:0.4rem;">${idx + 1}.</span>
      <textarea class="sheet-input" rows="2" placeholder="Write step instruction...">${escapeHtml(stepText)}</textarea>
      <button type="button" class="btn btn-sm btn-danger" title="Remove step">✕</button>
    `;

		row.querySelector('textarea').addEventListener('input', (e) => {
			draftSteps[idx] = e.target.value;
		});

		row.querySelector('button').addEventListener('click', () => {
			draftSteps.splice(idx, 1);
			renderStepsRows();
		});

		container.appendChild(row);
	});
}

document.getElementById('add-step-row-btn').addEventListener('click', () => {
	draftSteps.push('');
	renderStepsRows();
	document.querySelector('#steps-rows textarea:last-of-type')?.focus();
});

document.getElementById('save-steps-btn').addEventListener('click', () => {
	const recipe = state.recipes.find((r) => r.id === activeStepsRecipeId);
	if (recipe) {
		recipe.steps = draftSteps.map((s) => s.trim()).filter(Boolean);
		saveState();
	}
	document.getElementById('steps-modal').classList.remove('active');
	activeStepsRecipeId = null;
});

document.getElementById('close-modal-btn').addEventListener('click', closeModal);
document.getElementById('close-steps-btn').addEventListener('click', closeStepsModal);

// Initial Render
render();

