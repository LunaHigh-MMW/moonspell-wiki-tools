window.MM_API = {
  async fetchWiki(params) {
    const url = new URL(window.MM_CONFIG.WIKI_API);
    const queryParams = Object.assign({ origin: '*', format: 'json' }, params);
    Object.keys(queryParams).forEach((key) => {
      url.searchParams.append(key, queryParams[key]);
    });
    const response = await fetch(url);
    return await response.json();
  },

  async fetchWikiChunks(titlesArray, baseParams, chunkSize = 40) {
    const chunks = [];
    for (let i = 0; i < titlesArray.length; i += chunkSize) {
      chunks.push(titlesArray.slice(i, i + chunkSize));
    }
    let allPages = {};
    for (const chunk of chunks) {
      try {
        const res = await window.MM_API.fetchWiki(
          Object.assign({}, baseParams, { titles: chunk.join('|') })
        );
        if (res.query && res.query.pages) {
          allPages = Object.assign(allPages, res.query.pages);
        }
      } catch (e) {
        console.error('Chunk fetch error:', e);
      }
    }
    return allPages;
  },

  async getCategoryMembers(categoryTitle, cmtype = 'file') {
    const membersList = [];
    let cmcontinue = null;
    try {
      do {
        const params = {
          action: 'query',
          list: 'categorymembers',
          cmtitle: 'Category:' + categoryTitle,
          cmtype: cmtype,
          cmlimit: 500
        };
        if (cmcontinue) params.cmcontinue = cmcontinue;
        const data = await window.MM_API.fetchWiki(params);
        const members = (data.query && data.query.categorymembers) || [];
        members.forEach((m) => membersList.push(m.title));
        cmcontinue = data.continue && data.continue.cmcontinue;
      } while (cmcontinue);
    } catch (e) {
      console.error('Category fetch error:', categoryTitle, e);
    }
    return membersList;
  },

  async getPagesImages(pageTitles) {
    const usedImages = new Set();
    if (!pageTitles || pageTitles.length === 0) return usedImages;
    const pages = await window.MM_API.fetchWikiChunks(
      pageTitles,
      { action: 'query', prop: 'images', imlimit: 500 },
      50
    );
    Object.values(pages).forEach((page) => {
      if (page.images) {
        page.images.forEach((img) => usedImages.add(img.title));
      }
    });
    return usedImages;
  },

  async syncConfigFromLuaModule() {
    const fallbackFileTypes = [
      'Site', 'Comparison', 'Art', 'Logo', 'Doll', 'Promo',
      'Concept', 'Event', 'Quiz Break', 'Brain Break', 'Music Video', 'Other'
    ];
    if (!window.MM_CONFIG.FILE_TYPES) {
      window.MM_CONFIG.FILE_TYPES = fallbackFileTypes.slice();
    }

    try {
      const [luaRes, itemSubcats] = await Promise.all([
        window.MM_API.fetchWiki({
          action: 'query',
          titles: 'Module:FileAutoFill',
          prop: 'revisions',
          rvprop: 'content',
          rvslots: 'main'
        }),
        window.MM_API.getCategoryMembers('Items', 'subcat')
      ]);

      const pages = (luaRes.query && luaRes.query.pages) || {};
      const pageObj = Object.values(pages)[0];
      const luaCode =
        (pageObj && pageObj.revisions && pageObj.revisions[0] && pageObj.revisions[0].slots && pageObj.revisions[0].slots.main && pageObj.revisions[0].slots.main['*']) ||
        (pageObj && pageObj.revisions && pageObj.revisions[0] && pageObj.revisions[0]['*']) ||
        '';

      if (luaCode) {
        const extractLuaTableValues = (tableName) => {
          const blockMatch = luaCode.match(new RegExp(`local\\s+${tableName}\\s*=\\s*\\{([\\s\\S]*?)\\n\\s*\\}`));
          if (!blockMatch) return [];
          const values = [];
          const entryRegex = /\["[^"]+"\]\s*=\s*"([^"]+)"/g;
          let m;
          while ((m = entryRegex.exec(blockMatch[1])) !== null) {
            if (!values.includes(m[1])) values.push(m[1]);
          }
          return values;
        };

        const parsedChars = extractLuaTableValues('characterMap');
        if (parsedChars.length > 0) {
          window.MM_CONFIG.CHARACTERS = parsedChars.sort();
        }

        const parsedTypes = extractLuaTableValues('typeMap');
        if (parsedTypes.length > 0) {
          if (!parsedTypes.includes('Other')) parsedTypes.push('Other');
          window.MM_CONFIG.FILE_TYPES = parsedTypes;
        }
      }

      if (itemSubcats.length > 0) {
        const parsedItems = itemSubcats
          .map((catTitle) => catTitle.replace(/^Category:/i, '').trim())
          .filter(Boolean);
        if (parsedItems.length > 0) {
          window.MM_CONFIG.ITEMS = parsedItems.sort();
        }
      }
    } catch (e) {
      console.error('Failed to sync config from wiki:', e);
    }
  },

  normalizeTitle(title) {
    return String(title).toLowerCase().replace(/_/g, ' ').trim();
  },

  stripFilePrefix(name) {
    return String(name).trim().replace(/^(File|Image|Файл):/i, '').replace(/_/g, ' ');
  },

  escapeHtml(text) {
    const amp = String.fromCharCode(38);
    return String(text)
      .replace(/&/g, amp + 'amp;')
      .replace(/</g, amp + 'lt;')
      .replace(/>/g, amp + 'gt;')
      .replace(/"/g, amp + 'quot;')
      .replace(/'/g, amp + '#39;');
  },

  flashButtonText(btn, tempText, duration = 1500) {
    if (!btn) return;
    const original = btn.textContent;
    btn.textContent = tempText;
    setTimeout(() => {
      btn.textContent = original;
    }, duration);
  },

  renderNav(containerId) {
    const container = document.getElementById(containerId);
    if (!container) return;
    const currentFile = decodeURIComponent(location.pathname.split('/').pop() || 'index.html');
    container.innerHTML = window.MM_CONFIG.TOOLS_NAV
      .filter((item) => item.href !== currentFile)
      .map((item) => `<a href="${item.href}">${item.label}</a>`)
      .join('<span>•</span>');
  }
};
