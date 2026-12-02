const repository = "QAEngin/xml";
const branch = "main";
const phonebook = "oryeuda.html";
const fileUrl = `https://raw.githubusercontent.com/${repository}/${branch}/${phonebook}`;
const contentsUrl = `https://api.github.com/repos/${repository}/contents/${phonebook}`;
const addContact = document.querySelector("#add-contact");
const search = document.querySelector("#search");
const rows = document.querySelector("#contacts");
const listStatus = document.querySelector("#list-status");
const retryLoad = document.querySelector("#retry-load");
const notice = document.querySelector("#notice");
const editor = document.querySelector("#editor");
const editForm = document.querySelector("#edit-form");
const editTitle = document.querySelector("#edit-title");
const editName = document.querySelector("#edit-name");
const editExtension = document.querySelector("#edit-extension");
const existingExtension = document.querySelector("#existing-extension");
const newExtensionField = document.querySelector("#new-extension-field");
const newExtension = document.querySelector("#new-extension");
const tokenSection = document.querySelector("#token-section");
const tokenInput = document.querySelector("#github-token");
const tokenHelp = document.querySelector("#token-help");
const editStatus = document.querySelector("#edit-status");
const saveButton = document.querySelector("#save-name");
const cancelButton = document.querySelector("#cancel-edit");
const sortColumns = {
    name: document.querySelector("#name-column"),
    extension: document.querySelector("#extension-column")
};
const collator = new Intl.Collator("he", { numeric: true, sensitivity: "base" });
const xmlParser = new DOMParser();

let contacts = [];
let sortKey = "name";
let sortDirection = 1;
let editingContact;
let githubToken = "";
let noticeTimeout;

function showNotice(message, success = false) {
    clearTimeout(noticeTimeout);
    notice.classList.toggle("success-notice", success);
    notice.textContent = message;
    if (success) {
        noticeTimeout = setTimeout(() => showNotice(""), 4500);
    }
}

function parseDirectory(source) {
    const xml = xmlParser.parseFromString(source, "application/xml");
    if (xml.documentElement.localName !== "YealinkIPPhoneDirectory" || xml.querySelector("parsererror")) {
        throw new Error("מבנה קובץ Yealink אינו תקין.");
    }

    // Keep the original name offsets so a save does not reserialize the phonebook.
    const pattern = /<DirectoryEntry>\s*<Name>([^<]*)<\/Name>\s*<Telephone>[^<]*<\/Telephone>\s*<\/DirectoryEntry>/gd;
    const entries = [...xml.documentElement.children];
    const matches = [...source.matchAll(pattern)];
    if (entries.length !== matches.length) {
        throw new Error("מבנה הרשומות בקובץ Yealink השתנה.");
    }

    return entries.map((entry, index) => {
        const match = matches[index];
        const [name, telephone] = entry.children;
        if (entry.tagName !== "DirectoryEntry" || name?.tagName !== "Name" || telephone?.tagName !== "Telephone" ||
            entry.children.length !== 2 || !entry.isEqualNode(xmlParser.parseFromString(match[0], "application/xml").documentElement)) {
            throw new Error("מבנה הרשומות בקובץ Yealink השתנה.");
        }
        return {
            name: name.textContent,
            extension: telephone.textContent.trim(),
            nameRange: match.indices[1]
        };
    });
}

function normalizeSearch(text) {
    return text.normalize("NFKD").replace(/\p{M}/gu, "").toLocaleLowerCase("he").trim();
}

function renderContacts() {
    const terms = normalizeSearch(search.value).split(/\s+/);
    const visible = contacts.filter(({ name, extension }) =>
        terms.every(term => normalizeSearch(name).includes(term) || extension.includes(term))
    );
    const otherKey = sortKey === "name" ? "extension" : "name";
    visible.sort((a, b) =>
        sortDirection * collator.compare(a[sortKey], b[sortKey]) || collator.compare(a[otherKey], b[otherKey])
    );
    const matchingRows = new Map();
    for (const contact of visible) {
        const key = JSON.stringify([contact.extension, contact.name]);
        if (!matchingRows.has(key)) matchingRows.set(key, []);
        matchingRows.get(key).push(contact);
    }
    const tableRows = document.createDocumentFragment();
    for (const contact of visible) {
        const row = document.createElement("tr");
        const nameCell = row.insertCell();
        const name = document.createElement("bdi");
        name.textContent = contact.name;
        const edit = document.createElement("button");
        edit.type = "button";
        edit.className = "edit-button secondary";
        edit.textContent = "✎";
        const matching = matchingRows.get(JSON.stringify([contact.extension, contact.name]));
        let rowLabel = "";
        nameCell.append(name);
        if (matching.length > 1) {
            rowLabel = `רשומה ${matching.indexOf(contact) + 1} מתוך ${matching.length}`;
            const label = document.createElement("small");
            label.className = "matching-contact";
            label.textContent = rowLabel;
            nameCell.append(label);
        }
        edit.setAttribute("aria-label", `עריכת ${contact.name}, שלוחה ${contact.extension}${rowLabel ? `, ${rowLabel}` : ""}`);
        edit.title = "עריכת שם";
        edit.addEventListener("click", () => openEditor(contact));
        nameCell.append(edit);
        const extension = row.insertCell();
        extension.className = "extension";
        const number = document.createElement("bdi");
        number.textContent = contact.extension;
        extension.append(number);
        tableRows.append(row);
    }
    rows.replaceChildren(tableRows);
    listStatus.textContent = visible.length ? `${visible.length} אנשי קשר` : "לא נמצאו אנשי קשר";
}

async function loadContacts() {
    addContact.disabled = true;
    retryLoad.hidden = true;
    listStatus.textContent = "טוען אנשי קשר…";
    try {
        const response = await fetch(fileUrl, { cache: "no-store" });
        if (!response.ok) throw new Error();
        contacts = parseDirectory(await response.text());
        renderContacts();
    } catch {
        listStatus.textContent = "טעינת אנשי הקשר מ־משרת נכשלה.";
        retryLoad.hidden = false;
    } finally {
        addContact.disabled = false;
    }
}

function setTokenField() {
    tokenSection.hidden = Boolean(githubToken);
    tokenInput.required = !githubToken;
    tokenInput.value = "";
}

function openEditor(contact) {
    if (contact) {
        const matching = contacts.filter(item => item.extension === contact.extension);
        editingContact = {
            name: contact.name,
            extension: contact.extension,
            position: matching.indexOf(contact),
            previousNames: matching.map(item => item.name)
        };
    } else {
        editingContact = undefined;
    }
    const adding = !contact;
    editTitle.textContent = adding ? "הוספת איש קשר" : "עריכת שם נציג";
    editName.value = contact?.name ?? "";
    editExtension.textContent = contact?.extension ?? "";
    existingExtension.hidden = adding;
    newExtensionField.hidden = !adding;
    newExtension.disabled = !adding;
    newExtension.required = adding;
    newExtension.value = "";
    tokenHelp.hidden = adding;
    if (adding) {
        tokenInput.removeAttribute("aria-describedby");
    } else {
        tokenInput.setAttribute("aria-describedby", tokenHelp.id);
    }
    editStatus.textContent = "";
    showNotice("");
    setTokenField();
    editor.showModal();
    editName.select();
}

function setSaving(saving) {
    saveButton.disabled = saving;
    cancelButton.disabled = saving;
    editName.readOnly = saving;
    newExtension.readOnly = saving;
    tokenInput.readOnly = saving;
}

async function githubRequest(method, token, body) {
    const url = method === "GET" ? `${contentsUrl}?ref=${branch}` : contentsUrl;
    const response = await fetch(url, {
        method,
        cache: "no-store",
        redirect: "error",
        headers: {
            Accept: "application/vnd.github+json",
            Authorization: `Bearer ${token}`,
            ...(body ? { "Content-Type": "application/json" } : {})
        },
        body: body ? JSON.stringify(body) : undefined
    });
    if (response.ok) return response.json();
    if ([401, 403, 404].includes(response.status)) {
        githubToken = "";
        setTokenField();
        throw new Error("GitHub סירב לבקשה. בדקו שהאסימון בתוקף, שיש לו הרשאת כתיבה לריפו ושהענף מאפשר שמירה ישירה.");
    }
    if (response.status === 409) {
        throw new Error("הקובץ השתנה בזמן השמירה. נסו לשמור שוב כדי לבדוק את הגרסה העדכנית.");
    }
    throw new Error(`השמירה ב־GitHub נכשלה (‎${response.status}‎).`);
}

function encodeContent(source) {
    const bytes = new TextEncoder().encode(source);
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
}

function escapeXml(name) {
    return name.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function appendContact(source, escapedName, extension) {
    const closingTag = source.lastIndexOf("</YealinkIPPhoneDirectory>");
    const lineStart = source.lastIndexOf("\n", closingTag) + 1;
    const closingOnOwnLine = /^[\t ]*$/.test(source.slice(lineStart, closingTag));
    const insertAt = closingOnOwnLine ? lineStart : closingTag;
    const newline = source.match(/\r?\n/)?.[0] ?? "\n";
    const indent = source.match(/^[\t ]*(?=<DirectoryEntry>)/m)?.[0] ?? "    ";
    const entry = `${indent}<DirectoryEntry><Name>${escapedName}</Name><Telephone>${extension}</Telephone></DirectoryEntry>`;
    const insertion = (closingOnOwnLine ? "" : newline) + entry + newline;
    return source.slice(0, insertAt) + insertion + source.slice(insertAt);
}

function findEditableContact(matches, selection, newName) {
    const { position, previousNames } = selection;
    // Only use the selected position while the other records for this extension still match.
    if (position < 0 || matches.length !== previousNames.length) return;
    const sameRecords = matches.every(({ name }, index) =>
        name === previousNames[index] || (index === position && name === newName)
    );
    if (sameRecords) return matches[position];
}

async function saveContact(event) {
    event.preventDefault();
    if (saveButton.disabled) return;
    const adding = !editingContact;
    const oldName = editingContact?.name;
    const extension = editingContact?.extension ?? newExtension.value.trim();
    const newName = editName.value.trim();
    if (!newName) {
        editStatus.textContent = "יש להזין שם נציג.";
        return;
    }
    if (newName === oldName) {
        editor.close();
        return;
    }
    if (adding && !/^[0-9]+$/.test(extension)) {
        editStatus.textContent = "יש להזין מספר שלוחה שמכיל ספרות בלבד.";
        newExtension.focus();
        return;
    }
    const token = githubToken || tokenInput.value.trim();
    if (!token) {
        editStatus.textContent = "יש להזין אסימון GitHub.";
        return;
    }

    setSaving(true);
    editStatus.textContent = "בודק את הגרסה העדכנית ב־GitHub…";
    try {
        const file = await githubRequest("GET", token);
        if (file.encoding !== "base64" || !file.sha || typeof file.content !== "string") {
            throw new Error("GitHub החזיר קובץ בפורמט לא צפוי.");
        }
        const bytes = Uint8Array.from(atob(file.content), character => character.charCodeAt(0));
        const source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
        const latest = parseDirectory(source);
        const matches = latest.filter(contact => contact.extension === extension);
        if (adding && matches.length) {
            contacts = latest;
            renderContacts();
            editStatus.textContent = `שלוחה ${extension} כבר קיימת בספר הטלפונים. הזינו שלוחה פנויה.`;
            newExtension.focus();
            newExtension.select();
            return;
        }
        const contact = editingContact && findEditableContact(matches, editingContact, newName);
        if (!adding && !contact) {
            contacts = latest;
            renderContacts();
            editor.close();
            search.focus();
            showNotice(`הרשומה של שלוחה ${extension} השתנתה ב־GitHub. הרשימה רועננה. פתחו מחדש את הרשומה כדי לערוך אותה.`);
            return;
        }

        let successMessage;
        if (contact?.name === newName) {
            contacts = latest;
            showNotice(`השם בשלוחה ${extension} כבר מעודכן ב־GitHub.`);
        } else {
            const escapedName = escapeXml(newName);
            let updated;
            if (adding) {
                updated = appendContact(source, escapedName, extension);
            } else {
                const [start, end] = contact.nameRange;
                updated = source.slice(0, start) + escapedName + source.slice(end);
            }
            const updatedContacts = parseDirectory(updated);
            if (adding && !updatedContacts.some(item => item.extension === extension && item.name === newName)) {
                throw new Error("הוספת הרשומה לקובץ Yealink נכשלה.");
            }
            editStatus.textContent = "שומר ב־GitHub…";
            await githubRequest("PUT", token, {
                message: adding ? `Add contact for extension ${extension}` : `Update contact name for extension ${extension}`,
                content: encodeContent(updated),
                branch,
                sha: file.sha
            });
            contacts = updatedContacts;
            successMessage = adding ? "איש קשר חדש נשמר בהצלחה" : "נשמר בהצלחה";
        }
        githubToken = token;
        editor.close();
        renderContacts();
        search.focus();
        if (successMessage) showNotice(successMessage, true);
    } catch (error) {
        editStatus.textContent = error instanceof TypeError
            ? "התקשורת עם GitHub נכשלה. נסו לשמור שוב כדי לבדוק אם השינוי נקלט."
            : error.message;
    } finally {
        setSaving(false);
    }
}

for (const [key, column] of Object.entries(sortColumns)) {
    column.querySelector("button").addEventListener("click", () => {
        sortDirection = sortKey === key ? -sortDirection : 1;
        sortKey = key;
        for (const [columnKey, header] of Object.entries(sortColumns)) {
            header.removeAttribute("aria-sort");
            header.querySelector("span").textContent = columnKey === key ? (sortDirection === 1 ? "↑" : "↓") : "";
        }
        column.setAttribute("aria-sort", sortDirection === 1 ? "ascending" : "descending");
        if (!contacts.length) return;
        renderContacts();
    });
}

search.addEventListener("input", () => {
    if (contacts.length) renderContacts();
});
retryLoad.addEventListener("click", loadContacts);
addContact.addEventListener("click", () => openEditor());
editForm.addEventListener("submit", saveContact);
cancelButton.addEventListener("click", () => editor.close());
editor.addEventListener("cancel", event => {
    if (saveButton.disabled) event.preventDefault();
});
editor.addEventListener("close", () => {
    tokenInput.value = "";
});
document.querySelector("#copy-link").addEventListener("click", async () => {
    try {
        await navigator.clipboard.writeText(fileUrl);
        showNotice("הקישור לקובץ Yealink הועתק.");
    } catch {
        showNotice(`העתקת הקישור נכשלה. אפשר להעתיק את הכתובת ידנית. ${fileUrl}`);
    }
});

loadContacts();
