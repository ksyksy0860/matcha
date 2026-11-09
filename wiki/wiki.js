async function loadWiki() {
    const contentDiv = document.getElementById('content');

    let docName = decodeURIComponent(window.location.hash.replace('#', '')).trim() || '대문';
    docName = docName.replaceAll('-', ' ');

    const targetUrl = `./documents/${docName}.html`;

    try {
        const response = await fetch(targetUrl);

        if (!response.ok) {
            contentDiv.innerHTML = `
                <div class="error-box">
                    <h1>${docName}</h1>
                    <p><strong>'${docName}'</strong> 문서를 찾을 수 없습니다.</p>
                </div>
            `;

            return;
        }

        document.title = `말차위키 - ${docName}`;
        const htmlText = await response.text();
        contentDiv.innerHTML = `<h1>${docName}</h1>\n${htmlText}`;
    } catch (error) {
        showError(
            contentDiv, 
            docName, 
            `문서를 불러오는 중 오류가 발생했습니다.`
        );
    }
}

function showError(element, title, message) {
    element.innerHTML = `
        <div class="error-box">
            <h1>${title}</h1>
            <p><strong>${message}</strong></p>
        </div>
    `;
    document.title = `말차위키 - ${title}`;
}

window.addEventListener('hashchange', loadWiki);
window.addEventListener('DOMContentLoaded', loadWiki);