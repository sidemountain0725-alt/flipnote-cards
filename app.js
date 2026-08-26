import { initializeApp } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/12.18.0/firebase-auth.js";
import {
  getFirestore,
  collection,
  addDoc,
  doc,
  updateDoc,
  deleteDoc,
  getDocs,
  query,
  where,
  orderBy,
  serverTimestamp,
  writeBatch
} from "https://www.gstatic.com/firebasejs/12.18.0/firebase-firestore.js";

const cfg = window.FIREBASE_CONFIG || {};
const configured = cfg.apiKey && !cfg.apiKey.startsWith("YOUR_") && cfg.projectId && !cfg.projectId.startsWith("YOUR_");

const el = (id) => document.getElementById(id);
const folderView = el("folder-view");
const cardsView = el("cards-view");
const setupView = el("setup-view");
const folderList = el("folder-list");
const cardList = el("card-list");
const authButton = el("auth-button");
const userLabel = el("user-label");
const folderDialog = el("folder-dialog");
const folderForm = el("folder-form");
const folderNameInput = el("folder-name-input");
const folderDialogTitle = el("folder-dialog-title");
const folderMenuDialog = el("folder-menu-dialog");
const cardDialog = el("card-dialog");
const cardForm = el("card-form");
const cardDialogTitle = el("card-dialog-title");
const cardFolderSelect = el("card-folder-select");
const frontEditor = el("front-editor");
const backEditor = el("back-editor");
const deleteCardButton = el("delete-card-button");
const toast = el("toast");

let app, auth, db;
let currentUser = null;
let folders = [];
let cards = [];
let currentFolderId = null;
let globalSide = "front";
const flippedCards = new Set();
let editingCardId = null;
let editingFolderId = null;
let savedSelection = null;

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  window.setTimeout(() => toast.classList.remove("show"), 1800);
}

function showOnly(view) {
  [setupView, folderView, cardsView].forEach((v) => v.classList.add("hidden"));
  view.classList.remove("hidden");
}

function sanitizeRichText(html) {
  const template = document.createElement("template");
  template.innerHTML = html;
  const allowedTags = new Set(["DIV", "BR", "P", "SPAN", "B", "STRONG"]);
  const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_ELEMENT);
  const elements = [];
  while (walker.nextNode()) elements.push(walker.currentNode);

  for (const node of elements) {
    if (!allowedTags.has(node.tagName)) {
      node.replaceWith(...node.childNodes);
      continue;
    }
    const keep = {};
    if (node.hasAttribute("style")) {
      const temp = document.createElement("span");
      temp.setAttribute("style", node.getAttribute("style"));
      const color = temp.style.color;
      const backgroundColor = temp.style.backgroundColor;
      const fontWeight = temp.style.fontWeight;
      if (color) keep.color = color;
      if (backgroundColor) keep.backgroundColor = backgroundColor;
      if (fontWeight === "bold" || Number(fontWeight) >= 600) keep.fontWeight = "bold";
    }
    [...node.attributes].forEach((a) => node.removeAttribute(a.name));
    const css = Object.entries(keep).map(([k, v]) => `${k.replace(/[A-Z]/g, m => '-' + m.toLowerCase())}:${v}`).join(";");
    if (css) node.setAttribute("style", css);
  }
  return template.innerHTML;
}

function richTextHasContent(html) {
  const div = document.createElement("div");
  div.innerHTML = html;
  return div.textContent.trim().length > 0;
}

function renderFolderList() {
  folderList.innerHTML = "";
  if (!folders.length) {
    folderList.innerHTML = '<div class="empty-state">フォルダがありません。「フォルダ作成」から追加できます。</div>';
    return;
  }

  for (const folder of folders) {
    const count = cards.filter((c) => c.folderId === folder.id).length;
    const button = document.createElement("button");
    button.className = "folder-card";
    button.innerHTML = `
      <div class="folder-icon"></div>
      <div class="folder-name"></div>
      <div class="folder-count">${count} 枚</div>`;
    button.querySelector(".folder-name").textContent = folder.name;
    button.addEventListener("click", () => openFolder(folder.id));
    folderList.appendChild(button);
  }
}

function openFolder(folderId) {
  currentFolderId = folderId;
  globalSide = "front";
  flippedCards.clear();
  const folder = folders.find((f) => f.id === folderId);
  el("cards-heading").textContent = folder?.name || "";
  updateGlobalSideButtons();
  renderCards();
  showOnly(cardsView);
}

function updateGlobalSideButtons() {
  el("show-all-front").classList.toggle("active", globalSide === "front");
  el("show-all-back").classList.toggle("active", globalSide === "back");
}

function sideForCard(cardId) {
  if (!flippedCards.has(cardId)) return globalSide;
  return globalSide === "front" ? "back" : "front";
}

function renderCards() {
  cardList.innerHTML = "";
  const folderCards = cards.filter((c) => c.folderId === currentFolderId);
  if (!folderCards.length) {
    cardList.innerHTML = '<div class="empty-state">このフォルダにはカードがありません。上の「カード追加」から作成できます。</div>';
    return;
  }

  for (const card of folderCards) {
    const side = sideForCard(card.id);
    const wrapper = document.createElement("article");
    wrapper.className = "flashcard";
    wrapper.dataset.cardId = card.id;
    wrapper.innerHTML = `
      <div class="flashcard-topline">
        <span class="side-badge">${side === "front" ? "オモテ" : "ウラ"}</span>
        <button class="edit-card-button" type="button">編集</button>
      </div>
      <div class="card-face"></div>`;

    const face = wrapper.querySelector(".card-face");
    face.innerHTML = sanitizeRichText(card[side] || "");
    face.addEventListener("click", () => {
      if (flippedCards.has(card.id)) flippedCards.delete(card.id);
      else flippedCards.add(card.id);
      renderCards();
    });

    wrapper.querySelector(".edit-card-button").addEventListener("click", (event) => {
      event.stopPropagation();
      openCardEditor(card.id);
    });
    cardList.appendChild(wrapper);
  }
}

function populateFolderSelect(selectedId) {
  cardFolderSelect.innerHTML = "";
  for (const folder of folders) {
    const option = document.createElement("option");
    option.value = folder.id;
    option.textContent = folder.name;
    option.selected = folder.id === selectedId;
    cardFolderSelect.appendChild(option);
  }
}

function openCardEditor(cardId = null) {
  editingCardId = cardId;
  const card = cards.find((c) => c.id === cardId);
  cardDialogTitle.textContent = card ? "カードを編集" : "カードを追加";
  deleteCardButton.classList.toggle("hidden", !card);
  frontEditor.innerHTML = card?.front || "";
  backEditor.innerHTML = card?.back || "";
  populateFolderSelect(card?.folderId || currentFolderId || folders[0]?.id);
  cardDialog.showModal();
}

function saveSelectionFromEditor(editor) {
  const selection = window.getSelection();
  if (!selection || !selection.rangeCount) return;
  const range = selection.getRangeAt(0);
  if (editor.contains(range.commonAncestorContainer)) {
    savedSelection = { editor, range: range.cloneRange() };
  }
}

function restoreSelection(editor) {
  if (!savedSelection || savedSelection.editor !== editor) return;
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(savedSelection.range);
}

function applyFormat(toolbar, command, value = null) {
  const editor = el(toolbar.dataset.target);
  editor.focus();
  restoreSelection(editor);
  if (command === "clearHighlight") {
    document.execCommand("hiliteColor", false, "transparent");
    document.execCommand("backColor", false, "transparent");
  } else {
    document.execCommand(command, false, value);
  }
  saveSelectionFromEditor(editor);
}

for (const editor of [frontEditor, backEditor]) {
  ["keyup", "mouseup", "touchend", "input", "focus"].forEach((eventName) => {
    editor.addEventListener(eventName, () => saveSelectionFromEditor(editor));
  });
}

document.querySelectorAll(".rich-toolbar").forEach((toolbar) => {
  toolbar.addEventListener("mousedown", (e) => e.preventDefault());
  toolbar.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.dataset.command === "bold") applyFormat(toolbar, "bold");
    else if (button.classList.contains("text-color")) applyFormat(toolbar, "foreColor", button.dataset.color);
    else if (button.classList.contains("highlight-color")) applyFormat(toolbar, "hiliteColor", button.dataset.color);
    else if (button.dataset.command === "clearHighlight") applyFormat(toolbar, "clearHighlight");
  });
});

async function loadData() {
  const foldersQuery = query(collection(db, "users", currentUser.uid, "folders"), orderBy("createdAt", "asc"));
  const cardsQuery = query(collection(db, "users", currentUser.uid, "cards"), orderBy("createdAt", "asc"));
  const [folderSnap, cardSnap] = await Promise.all([getDocs(foldersQuery), getDocs(cardsQuery)]);
  folders = folderSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  cards = cardSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

  if (!folders.length) {
    await seedDefaultData();
    return loadData();
  }
  renderFolderList();
}

async function seedDefaultData() {
  const folderRef = await addDoc(collection(db, "users", currentUser.uid, "folders"), {
    name: "一時保存",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  await addDoc(collection(db, "users", currentUser.uid, "cards"), {
    folderId: folderRef.id,
    front: '⭐︎<div><span style="background-color:#bbf7d0">brings about</span> a major change</div>',
    back: '✔︎<div>大きな変化を<span style="background-color:#bbf7d0">もたらす</span></div>',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
}

async function createOrRenameFolder() {
  const name = folderNameInput.value.trim();
  if (!name) return;
  if (editingFolderId) {
    await updateDoc(doc(db, "users", currentUser.uid, "folders", editingFolderId), {
      name,
      updatedAt: serverTimestamp()
    });
  } else {
    await addDoc(collection(db, "users", currentUser.uid, "folders"), {
      name,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  }
  folderDialog.close();
  await loadData();
  if (currentFolderId) {
    const folder = folders.find((f) => f.id === currentFolderId);
    if (folder) el("cards-heading").textContent = folder.name;
  }
  showToast("保存しました");
}

async function saveCard() {
  const front = sanitizeRichText(frontEditor.innerHTML);
  const back = sanitizeRichText(backEditor.innerHTML);
  if (!richTextHasContent(front) && !richTextHasContent(back)) {
    showToast("オモテかウラに内容を入力してください");
    return;
  }
  const payload = {
    folderId: cardFolderSelect.value,
    front,
    back,
    updatedAt: serverTimestamp()
  };

  if (editingCardId) {
    await updateDoc(doc(db, "users", currentUser.uid, "cards", editingCardId), payload);
  } else {
    await addDoc(collection(db, "users", currentUser.uid, "cards"), {
      ...payload,
      createdAt: serverTimestamp()
    });
  }
  cardDialog.close();
  await loadData();
  if (currentFolderId) renderCards();
  showToast("カードを保存しました");
}

async function removeCard() {
  if (!editingCardId) return;
  if (!confirm("このカードを削除しますか？")) return;
  await deleteDoc(doc(db, "users", currentUser.uid, "cards", editingCardId));
  cardDialog.close();
  await loadData();
  renderCards();
  showToast("カードを削除しました");
}

async function removeCurrentFolder() {
  const folder = folders.find((f) => f.id === currentFolderId);
  if (!folder) return;
  if (!confirm(`「${folder.name}」と、その中のカードをすべて削除しますか？`)) return;

  const batch = writeBatch(db);
  cards.filter((c) => c.folderId === currentFolderId).forEach((c) => {
    batch.delete(doc(db, "users", currentUser.uid, "cards", c.id));
  });
  batch.delete(doc(db, "users", currentUser.uid, "folders", currentFolderId));
  await batch.commit();
  currentFolderId = null;
  folderMenuDialog.close();
  await loadData();
  showOnly(folderView);
  showToast("フォルダを削除しました");
}

function openFolderDialog(mode) {
  if (mode === "rename") {
    editingFolderId = currentFolderId;
    const folder = folders.find((f) => f.id === currentFolderId);
    folderDialogTitle.textContent = "フォルダ名を変更";
    folderNameInput.value = folder?.name || "";
  } else {
    editingFolderId = null;
    folderDialogTitle.textContent = "フォルダを作成";
    folderNameInput.value = "";
  }
  folderDialog.showModal();
  window.setTimeout(() => folderNameInput.focus(), 50);
}

el("new-folder-button").addEventListener("click", () => openFolderDialog("create"));
el("back-to-folders").addEventListener("click", () => {
  currentFolderId = null;
  renderFolderList();
  showOnly(folderView);
});
el("folder-menu-button").addEventListener("click", () => folderMenuDialog.showModal());
el("rename-folder-button").addEventListener("click", () => {
  folderMenuDialog.close();
  openFolderDialog("rename");
});
el("delete-folder-button").addEventListener("click", removeCurrentFolder);
el("new-card-button").addEventListener("click", () => openCardEditor());
el("show-all-front").addEventListener("click", () => {
  globalSide = "front";
  flippedCards.clear();
  updateGlobalSideButtons();
  renderCards();
});
el("show-all-back").addEventListener("click", () => {
  globalSide = "back";
  flippedCards.clear();
  updateGlobalSideButtons();
  renderCards();
});
folderForm.addEventListener("submit", (event) => {
  event.preventDefault();
  createOrRenameFolder().catch(console.error);
});
cardForm.addEventListener("submit", (event) => {
  event.preventDefault();
  saveCard().catch(console.error);
});
deleteCardButton.addEventListener("click", () => removeCard().catch(console.error));

async function login() {
  const provider = new GoogleAuthProvider();
  try {
    await signInWithPopup(auth, provider);
  } catch (error) {
    if (["auth/popup-blocked", "auth/cancelled-popup-request", "auth/operation-not-supported-in-this-environment"].includes(error.code)) {
      await signInWithRedirect(auth, provider);
    } else {
      throw error;
    }
  }
}

if (!configured) {
  authButton.disabled = true;
  userLabel.textContent = "Firebase未設定";
  showOnly(setupView);
} else {
  app = initializeApp(cfg);
  auth = getAuth(app);
  db = getFirestore(app);

  authButton.addEventListener("click", async () => {
    if (currentUser) await signOut(auth);
    else await login();
  });

  onAuthStateChanged(auth, async (user) => {
    currentUser = user;
    if (!user) {
      folders = [];
      cards = [];
      userLabel.textContent = "";
      authButton.textContent = "Googleでログイン";
      folderList.innerHTML = '<div class="empty-state">Googleでログインするとカードを利用できます。</div>';
      showOnly(folderView);
      return;
    }

    userLabel.textContent = user.displayName || user.email || "ログイン中";
    authButton.textContent = "ログアウト";
    try {
      await loadData();
      showOnly(folderView);
    } catch (error) {
      console.error(error);
      showToast("データの読み込みに失敗しました");
    }
  });
}
