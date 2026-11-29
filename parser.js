(function (root) {
  "use strict";

  var CATEGORIES = [
    "精肉・鮮魚",
    "野菜・冷凍",
    "調味料・缶詰",
    "卵・乳製品・その他"
  ];

  var TEMPLATES = {
    obsidianMarkdown: [
      "---",
      "title: 鶏胸肉のねぎ塩弁当",
      "channel: カスタム",
      "servings: 5",
      "storage_days: 5",
      "kcal: 470",
      "protein: 33.1",
      "fat: 10.8",
      "carbs: 58.2",
      "youtube_url: https://www.youtube.com/watch?v=zRsORgW7EMs",
      "tags:",
      "  - 高タンパク",
      "  - 冷凍可",
      "  - 鶏むね肉",
      "  - レンジ調理",
      "---",
      "# 鶏胸肉のねぎ塩弁当",
      "",
      "## 材料",
      "- 鶏むね肉（皮なし） 650g",
      "- 長ネギ 1.5本",
      "- ご飯（炊いたもの） 750g",
      "- 鶏ガラスープの素 小さじ2",
      "- ごま油 大さじ3",
      "- 片栗粉 大さじ2",
      "- にんにくチューブ 適量",
      "- 塩 適量",
      "- 黒コショウ 適量",
      "",
      "## 手順",
      "1. 長ネギはみじん切り、鶏むね肉は皮を取って一口大に切る。",
      "2. ボウルに長ネギ・鶏ガラスープの素・にんにく・ごま油大さじ2を混ぜる。",
      "3. フライパンで鶏むね肉に片栗粉をまぶし、塩とごま油大さじ1をかけて焼く。",
      "4. 焼けた鶏肉をボウルに入れて黒コショウを振りよく混ぜ、ご飯と一緒に5食分へ詰めて冷凍保存する（食べる時は600Wで5分加熱）。"
    ].join("\n"),
    sampleCsv: [
      "タイトル,食数,タグ,冷凍目安日数,カロリー,P,F,C,材料,手順,YouTubeURL",
      "\"鶏胸肉の旨辛コチュジャン弁当\",5,\"カスタム/高タンパク/冷凍可/鶏むね肉/低脂質\",5,485,38.4,7.8,63.2,\"鶏むね肉（皮なし） 700g;玉ねぎ 1個;ピーマン 3個;コチュジャン 大さじ2;醤油 大さじ2;酒 大さじ1;片栗粉 大さじ2;ごま油 大さじ1;ご飯（炊いたもの） 750g\",\"鶏むね肉を一口大に切り片栗粉をまぶす;野菜を細切りにする;フライパンにごま油を引いて鶏肉と野菜を炒め調味料を絡める;5食分に分けて冷ましてから冷凍する\",\"https://www.youtube.com/watch?v=example0001\""
    ].join("\n")
  };

  function toHalfWidth(str) {
    return String(str || "")
      .replace(/[０-９．]/g, function (ch) {
        return String.fromCharCode(ch.charCodeAt(0) - 0xFEE0);
      })
      .replace(/[／]/g, "/")
      .replace(/：/g, ":")
      .replace(/　/g, " ");
  }

  function normalizeNumber(raw) {
    if (typeof raw === "number") return isFinite(raw) ? raw : NaN;
    var s = toHalfWidth(raw)
      .replace(/,/g, "")
      .replace(/約/g, "")
      .replace(/½/g, "1/2")
      .replace(/¼/g, "1/4")
      .replace(/¾/g, "3/4")
      .replace(/⅓/g, "1/3")
      .replace(/⅔/g, "2/3")
      .trim();

    if (!s) return NaN;

    var mixed = s.match(/^(\d+(?:\.\d+)?)\s*(?:と|アンド|\s)\s*(\d+)\s*\/\s*(\d+)$/);
    if (mixed) {
      var den = parseFloat(mixed[3]);
      return den ? parseFloat(mixed[1]) + parseFloat(mixed[2]) / den : NaN;
    }

    var frac = s.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
    if (frac) {
      var d = parseFloat(frac[2]);
      return d ? parseFloat(frac[1]) / d : NaN;
    }

    var num = parseFloat(s);
    return isFinite(num) ? num : NaN;
  }

  function round1(num) {
    return Math.round(num * 10) / 10;
  }

  function inferCategory(name) {
    var s = toHalfWidth(name).toLowerCase();

    // Check condiments / canned / dried seasonings BEFORE meat/fish so ツナ缶, トマト缶, 鶏ガラスープの素 classify properly
    if (/(缶|ノンオイル|ツナ|トマト缶|ホールトマト|ひよこ豆|キドニービーンズ|水煮|チューブ|おろし|顆粒|スープ|ガラスープ|鶏ガラ|鶏がら|コンソメ|だしの素|ダシダ|ほんだし|味の素|しょうゆ|醤油|みりん|料理酒|酒|白ワイン|ビネガー|酢|油|オイル|オリーブ|ごま油|バター|ピーナッツバター|ケチャップ|ソース|マヨ|マスタード|コチュジャン|豆板醤|甜麺醤|味噌|みそ|カレー粉|ターメリック|スパイス|バジル|オレガノ|パセリ|唐辛子|鷹の爪|山椒|塩|しお|こしょう|コショウ|胡椒|砂糖|オリゴ|ラカン|はちみつ|片栗粉|小麦粉|薄力粉|ベーキングパウダー|エッセンス|ごま|ゴマ|のり|海苔|ひじき|干し|切り干し|乾燥|かつお節)/.test(s)) {
      // Wait: ピーナッツバター and バター? バター is dairy ("卵・乳製品・その他"), ピーナッツバター is condiment
      if (/ピーナッツバター/.test(s)) return "調味料・缶詰";
      if (/^バター|バター$/.test(s.trim())) return "卵・乳製品・その他";
      return "調味料・缶詰";
    }

    if (/(卵|たまご|温玉|卵白|チーズ|ヨーグルト|牛乳|低脂肪乳|豆乳|ミルク|豆腐|高野豆腐|ごはん|ご飯|白米|玄米|米|オートミール|グラノーラ|プロテイン|大豆|マフィン|パン)/.test(s)) {
      return "卵・乳製品・その他";
    }

    if (/(鶏|むね|胸肉|もも|ささみ|鶏皮|豚|牛|ひき肉|ミンチ|挽肉|ベーコン|ハム|鮭|さけ|サケ|サバ|さば|ぶり|たら|魚|えび|エビ|いか|イカ|あさり|ほたて|肉)/.test(s)) {
      return "精肉・鮮魚";
    }

    if (/(冷凍|ブロッコリー|ほうれん草|小松菜|スイスチャード|キャベツ|白菜|レタス|玉ねぎ|玉ネギ|タマネギ|長ネギ|白ネギ|小ネギ|ねぎ|ネギ|ピーマン|パプリカ|にんじん|人参|キャロット|アスパラ|トマト|ミニトマト|しめじ|えのき|エリンギ|マッシュルーム|しいたけ|きのこ|ししとう|豆苗|もやし|大根|きゅうり|じゃがいも|ズッキーニ|にんにく|ニンニク|しょうが|生姜|パクチー|いんげん|えだ豆|ミックスベジタブル|オクラ|なす)/.test(s)) {
      return "野菜・冷凍";
    }

    return "卵・乳製品・その他";
  }

  function parseQuantityString(qtyRaw) {
    var q = toHalfWidth(qtyRaw)
      .replace(/https?:\/\/\S+/gi, "")
      .replace(/[（(][^）)]*(?:動画|参考|おすすめ|好み|目安)[^）)]*[）)]/g, "")
      .trim();

    if (!q) return { amount: 1, unit: "適量" };

    var vagueness = q.match(/^(適量|少々|お好み(?:で|量)?|好きなだけ|ひとつまみ|ふたつまみ)/);
    if (vagueness) {
      var vUnit = vagueness[1].indexOf("少々") !== -1 ? "少々" : "適量";
      return { amount: 1, unit: vUnit };
    }

    // e.g., 大さじ2, 小さじ1/2, 大さじ1.5, 大さじ1と1/2
    var spoon = q.match(/(?:各)?(大さじ|小さじ)\s*(\d+(?:\.\d+)?(?:\s*(?:と|\s)\s*\d+\/\d+)?|\d+\/\d+|½|¼|¾)/);
    if (spoon) {
      var val = normalizeNumber(spoon[2]);
      if (isFinite(val) && val > 0) {
        return { amount: round1(val), unit: spoon[1] };
      }
    }

    // e.g., 500g, 1.5kg -> convert kg to g, 200ml, 2合, 3本, 1個, 1袋, 1株, 5ふり
    var numUnit = q.match(/(\d+(?:\.\d+)?(?:\s*\/\s*\d+)?|½|¼|¾)\s*(kg|g|ml|l|合|個|本|枚|袋|株|房|玉|缶|束|パック|かけ|片|丁|ふり|カップ|スクープ)?/i);
    if (numUnit) {
      var n = normalizeNumber(numUnit[1]);
      var u = (numUnit[2] || "").trim() || "個";
      if (u.toLowerCase() === "kg" && isFinite(n)) {
        return { amount: round1(n * 1000), unit: "g" };
      }
      if (u.toLowerCase() === "l" && isFinite(n)) {
        return { amount: round1(n * 1000), unit: "ml" };
      }
      if (isFinite(n) && n > 0) {
        return { amount: round1(n), unit: u };
      }
    }

    return { amount: 1, unit: "適量" };
  }

  function cleanIngredientName(name) {
    return toHalfWidth(name)
      .replace(/^[\s・\-*•☆★◎○●□■]+/, "")
      .replace(/https?:\/\/\S+/gi, "")
      .trim();
  }

  function parseIngredientLine(rawLine) {
    var line = toHalfWidth(rawLine)
      .replace(/https?:\/\/\S+/gi, "")
      .trim();
    if (!line) return [];

    // Strip leading bullets
    line = line.replace(/^[\s・\-*•☆★◎○●]+/, "").trim();
    if (!line) return [];
    // Ignore heading-like lines like [材料], ・タレ, ＜下味＞
    if (/^([\[【<＜].*[\]】>＞]|材料|下味|タレ|ソース|サラダ|副菜|メイン|トッピング)/.test(line) && !/\d|適量|少々|大さじ|小さじ/.test(line)) {
      return [];
    }

    var namePart = "";
    var qtyPart = "";

    var colonIdx = line.indexOf(":");
    if (colonIdx !== -1) {
      namePart = line.slice(0, colonIdx).trim();
      qtyPart = line.slice(colonIdx + 1).trim();
    } else {
      // Match name followed by whitespace or ellipsis and quantity
      var m = line.match(/^(.+?)(?:…+|\.{2,}|\s+)((?:各)?(?:大さじ|小さじ|約)?\s*[\d½¼¾⅓⅔]+.*|(?:適量|少々|お好み.*|好きなだけ.*|ひとつまみ.*|ふたつまみ.*))$/);
      if (m) {
        namePart = m[1].trim();
        qtyPart = m[2].trim();
      } else {
        // Fallback: check inline number+unit at end
        var m2 = line.match(/^([^\d]+?)\s*(\d+(?:\.\d+)?\s*(?:kg|g|ml|合|個|本|枚|袋|株|玉|缶|束|パック).*)$/i);
        if (m2) {
          namePart = m2[1].trim();
          qtyPart = m2[2].trim();
        } else {
          namePart = line;
          qtyPart = "適量";
        }
      }
    }

    var parsedQty = parseQuantityString(qtyPart);
    // Support comma/Japanese-comma separated ingredients sharing quantity (e.g. しょうゆ、みりん、酒：各大さじ2)
    var names = namePart.split(/[、,]/).map(cleanIngredientName).filter(Boolean);
    if (names.length === 0) return [];

    return names.map(function (n) {
      return {
        name: n,
        amount: parsedQty.amount,
        unit: parsedQty.unit,
        category: inferCategory(n)
      };
    });
  }

  function extractPfcFromText(text) {
    var t = toHalfWidth(text);
    var kcal = 0;
    var protein = 0;
    var fat = 0;
    var carbs = 0;

    var kcalMatch = t.match(/(?:計\s*)?(\d+(?:\.\d+)?)\s*kcal/i) || t.match(/エネルギー[^\d]*(\d+(?:\.\d+)?)/);
    if (kcalMatch) kcal = Math.round(parseFloat(kcalMatch[1]));

    var pMatch = t.match(/(?:タンパク質|たんぱく質)?\s*P\s*[:]\s*(\d+(?:\.\d+)?)/i) || t.match(/(?:タンパク質|たんぱく質)\s*[:：]?\s*(\d+(?:\.\d+)?)\s*g?/);
    if (pMatch) protein = round1(parseFloat(pMatch[1]));

    var fMatch = t.match(/(?:脂質)?\s*F\s*[:]\s*(\d+(?:\.\d+)?)/i) || t.match(/脂質\s*[:：]?\s*(\d+(?:\.\d+)?)\s*g?/);
    if (fMatch) fat = round1(parseFloat(fMatch[1]));

    var cMatch = t.match(/(?:炭水化物)?\s*C\s*[:]\s*(\d+(?:\.\d+)?)/i) || t.match(/炭水化物\s*[:：]?\s*(\d+(?:\.\d+)?)\s*g?/);
    if (cMatch) carbs = round1(parseFloat(cMatch[1]));

    if (!kcal && (protein || fat || carbs)) {
      kcal = Math.round(protein * 4 + fat * 9 + carbs * 4);
    }

    return {
      kcal: kcal || 450,
      protein: protein || 35.0,
      fat: fat || 10.0,
      carbs: carbs || 55.0
    };
  }

  function buildAutoTags(channel, title, ingredients, steps, storageDays) {
    var tags = [];
    function add(tag) {
      if (tag && tags.indexOf(tag) === -1) tags.push(tag);
    }
    if (channel) add(channel);
    add("高タンパク");
    if (storageDays >= 3) add("冷凍可");
    var joinedIng = ingredients.map(function (i) { return i.name; }).join(" ");
    var joinedSteps = steps.join(" ");
    if (/鶏むね|鶏胸|むね肉|胸肉/.test(joinedIng + title)) add("鶏むね肉");
    if (/ささみ/.test(joinedIng + title)) add("ささみ");
    if (/レンジ|600W|500W/i.test(joinedSteps + title)) add("レンジ調理");
    if (/炊飯器|炊飯/.test(joinedSteps + title)) add("炊飯器");
    return tags;
  }

  function parseYouTubeDescription(text, overrides) {
    overrides = overrides || {};
    var normalized = toHalfWidth(text || "").replace(/\r\n/g, "\n");
    var lines = normalized.split("\n");

    // Extract YouTube URL from overrides or text
    var urlMatch = (overrides.youtubeUrl || "").trim() || (normalized.match(/https?:\/\/(?:www\.)?(?:youtube\.com\/watch\?v=[A-Za-z0-9_-]{11}|youtu\.be\/[A-Za-z0-9_-]{11})/) || [""])[0];

    // Servings
    var servings = parseInt(overrides.servings, 10) || 0;
    if (!servings) {
      var servMatch = normalized.match(/(\d+)\s*(?:食分|人前|人分|日分)/);
      servings = servMatch ? parseInt(servMatch[1], 10) : 5;
    }

    // Storage days
    var storageDays = parseInt(overrides.storageDays, 10) || 0;
    if (!storageDays) {
      var weekMatch = normalized.match(/冷凍[^\n]*?(\d+)\s*週間/);
      var dayMatch = normalized.match(/冷凍[^\n]*?(\d+)\s*日/);
      if (weekMatch) storageDays = parseInt(weekMatch[1], 10) * 7;
      else if (dayMatch) storageDays = parseInt(dayMatch[1], 10);
      else storageDays = 5;
    }

    var nutrition = extractPfcFromText(normalized);

    // Split sections: ingredients / steps / pfc
    var mode = "intro";
    var ingredients = [];
    var steps = [];
    var guessedTitle = "";

    for (var i = 0; i < lines.length; i++) {
      var raw = lines[i].trim();
      if (!raw) continue;

      if (!guessedTitle && !/^http|^[-=ー]+$|^※/.test(raw) && raw.length <= 60 && !/材料|作り方|手順|PFC/i.test(raw)) {
        guessedTitle = raw.replace(/^[【\[].*?[】\]]\s*/, "").trim();
      }

      if (/^[\[【]?\s*材料/.test(raw)) {
        mode = "ingredients";
        continue;
      }
      if (/^[\[【]?\s*(?:作り方|手順)/.test(raw)) {
        mode = "steps";
        continue;
      }
      if (/^[\[【]?\s*(?:PFC|カロリー|1食分|弁当1食分|栄養成分|保存方法|おすすめ|使用した|レシピ本|PR)/i.test(raw) || /^[-=ー]{5,}$/.test(raw)) {
        if (mode === "steps" || mode === "ingredients") mode = "other";
        continue;
      }

      if (mode === "ingredients") {
        if (/^http/.test(raw) || /^※/.test(raw)) continue;
        var parsedItems = parseIngredientLine(raw);
        for (var k = 0; k < parsedItems.length; k++) {
          ingredients.push(parsedItems[k]);
        }
      } else if (mode === "steps") {
        if (/^http/.test(raw) || /^※/.test(raw)) continue;
        var cleanedStep = raw.replace(/^(?:[①-⑳]|\d+[.)．、\s]+)\s*/, "").trim();
        if (cleanedStep && cleanedStep !== "完成") {
          steps.push(cleanedStep);
        }
      }
    }

    var title = (overrides.title || "").trim() || guessedTitle || "新規YouTubeレシピ";
    var channel = (overrides.channel || "").trim() || "カスタム";
    var tags = buildAutoTags(channel, title, ingredients, steps, storageDays);

    return {
      id: "custom-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
      title: title,
      channel: channel,
      youtubeUrl: urlMatch,
      servings: Math.max(1, Math.min(20, servings)),
      storageDays: Math.max(1, storageDays),
      nutrition: nutrition,
      tags: tags,
      ingredients: ingredients,
      steps: steps.length ? steps : ["材料を下ごしらえして加熱調理し、冷めてから保存容器に詰めて保存する。"]
    };
  }

  function parseObsidianMarkdown(mdText) {
    var text = String(mdText || "").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
    var frontmatter = {};
    var body = text;

    var fmMatch = text.match(/^---\s*\n([\s\S]*?)\n---\s*\n?([\s\S]*)$/);
    if (fmMatch) {
      var fmLines = fmMatch[1].split("\n");
      body = fmMatch[2];
      var currentListKey = null;
      for (var i = 0; i < fmLines.length; i++) {
        var line = fmLines[i];
        var listItem = line.match(/^\s*-\s+(.+)$/);
        if (listItem && currentListKey) {
          if (!Array.isArray(frontmatter[currentListKey])) frontmatter[currentListKey] = [];
          frontmatter[currentListKey].push(listItem[1].trim().replace(/^["']|["']$/g, ""));
          continue;
        }
        currentListKey = null;
        var kv = line.match(/^([A-Za-z0-9_]+)\s*:\s*(.*)$/);
        if (kv) {
          var key = kv[1].trim();
          var val = kv[2].trim();
          if (!val) {
            frontmatter[key] = [];
            currentListKey = key;
          } else if (val.charAt(0) === "[" && val.charAt(val.length - 1) === "]") {
            frontmatter[key] = val.slice(1, -1).split(",").map(function (s) {
              return s.trim().replace(/^["']|["']$/g, "");
            }).filter(Boolean);
          } else {
            frontmatter[key] = val.replace(/^["']|["']$/g, "");
          }
        }
      }
    }

    var bodyLines = body.split("\n");
    var headingTitle = "";
    var section = "";
    var ingredients = [];
    var steps = [];

    for (var j = 0; j < bodyLines.length; j++) {
      var bLine = bodyLines[j].trim();
      if (!bLine) continue;

      var h1 = bLine.match(/^#\s+(.+)$/);
      if (h1 && !headingTitle) {
        headingTitle = h1[1].trim();
        continue;
      }
      var h2 = bLine.match(/^#{2,3}\s+(.+)$/);
      if (h2) {
        var hText = h2[1].trim();
        if (/材料|食材|ingredients/i.test(hText)) section = "ingredients";
        else if (/手順|作り方|工程|steps/i.test(hText)) section = "steps";
        else section = "other";
        continue;
      }

      if (section === "ingredients") {
        var items = parseIngredientLine(bLine);
        for (var m = 0; m < items.length; m++) {
          ingredients.push(items[m]);
        }
      } else if (section === "steps") {
        var st = bLine.replace(/^(?:[-*]|\d+[.)．\s]+|[①-⑳])\s*/, "").trim();
        if (st) steps.push(st);
      }
    }

    var servings = parseInt(frontmatter.servings, 10) || 5;
    var storageDays = parseInt(frontmatter.storage_days || frontmatter.storageDays, 10) || 5;
    var kcal = parseFloat(frontmatter.kcal) || 0;
    var protein = parseFloat(frontmatter.protein) || 0;
    var fat = parseFloat(frontmatter.fat) || 0;
    var carbs = parseFloat(frontmatter.carbs) || 0;
    if (!kcal && (protein || fat || carbs)) {
      kcal = Math.round(protein * 4 + fat * 9 + carbs * 4);
    }

    var fmTags = Array.isArray(frontmatter.tags)
      ? frontmatter.tags.slice()
      : (typeof frontmatter.tags === "string" ? frontmatter.tags.split(/[,\s/]+/).filter(Boolean) : []);
    var title = frontmatter.title || headingTitle || "インポートレシピ";
    var channel = frontmatter.channel || "カスタム";
    if (fmTags.length === 0) {
      fmTags = buildAutoTags(channel, title, ingredients, steps, storageDays);
    }

    return {
      id: "md-" + Date.now() + "-" + Math.floor(Math.random() * 10000),
      title: title,
      channel: channel,
      youtubeUrl: frontmatter.youtube_url || frontmatter.youtubeUrl || "",
      servings: Math.max(1, servings),
      storageDays: Math.max(1, storageDays),
      nutrition: {
        kcal: Math.round(kcal || 450),
        protein: round1(protein || 35),
        fat: round1(fat || 10),
        carbs: round1(carbs || 50)
      },
      tags: fmTags,
      ingredients: ingredients,
      steps: steps.length ? steps : ["材料を下ごしらえして調理し、保存容器に詰める。"]
    };
  }

  function parseCsvRows(csvText) {
    var s = String(csvText || "").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    var rows = [];
    var row = [];
    var field = "";
    var inQuotes = false;

    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      if (inQuotes) {
        if (ch === "\"") {
          if (s.charAt(i + 1) === "\"") {
            field += "\"";
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
      } else {
        if (ch === "\"") {
          inQuotes = true;
        } else if (ch === ",") {
          row.push(field.trim());
          field = "";
        } else if (ch === "\n") {
          row.push(field.trim());
          if (row.some(function (cell) { return cell !== ""; })) {
            rows.push(row);
          }
          row = [];
          field = "";
        } else {
          field += ch;
        }
      }
    }
    if (field !== "" || row.length > 0) {
      row.push(field.trim());
      if (row.some(function (cell) { return cell !== ""; })) {
        rows.push(row);
      }
    }
    return rows;
  }

  function parseCSV(csvText) {
    var rows = parseCsvRows(csvText);
    var recipes = [];

    for (var i = 0; i < rows.length; i++) {
      var cols = rows[i];
      if (i === 0 && /タイトル|title/i.test(cols[0] || "")) {
        continue;
      }
      if (cols.length < 9) continue;

      var title = cols[0] || "CSVインポートレシピ";
      var servings = parseInt(cols[1], 10) || 5;
      var tags = (cols[2] || "").split(/[\/／|]/).map(function (t) { return t.trim(); }).filter(Boolean);
      var storageDays = parseInt(cols[3], 10) || 5;
      var kcal = parseFloat(cols[4]) || 450;
      var protein = parseFloat(cols[5]) || 35;
      var fat = parseFloat(cols[6]) || 10;
      var carbs = parseFloat(cols[7]) || 50;

      var ingredients = [];
      var ingRawList = (cols[8] || "").split(/[;；]/);
      for (var j = 0; j < ingRawList.length; j++) {
        var parsed = parseIngredientLine(ingRawList[j]);
        for (var k = 0; k < parsed.length; k++) {
          ingredients.push(parsed[k]);
        }
      }

      var steps = (cols[9] || "").split(/[;；]/).map(function (st) {
        return st.replace(/^(?:\d+[.)．\s]+|[①-⑳])\s*/, "").trim();
      }).filter(Boolean);

      var youtubeUrl = (cols[10] || "").trim();
      var channel = tags.indexOf("マッスルランチ") !== -1
        ? "マッスルランチ"
        : (tags.indexOf("たんぱく食堂") !== -1 ? "たんぱく食堂" : "カスタム");

      if (tags.length === 0) {
        tags = buildAutoTags(channel, title, ingredients, steps, storageDays);
      }

      recipes.push({
        id: "csv-" + Date.now() + "-" + i + "-" + Math.floor(Math.random() * 1000),
        title: title,
        channel: channel,
        youtubeUrl: youtubeUrl,
        servings: Math.max(1, servings),
        storageDays: Math.max(1, storageDays),
        nutrition: {
          kcal: Math.round(kcal),
          protein: round1(protein),
          fat: round1(fat),
          carbs: round1(carbs)
        },
        tags: tags,
        ingredients: ingredients,
        steps: steps.length ? steps : ["材料を調理して保存容器に詰める。"]
      });
    }

    return recipes;
  }

  var RecipeParser = {
    CATEGORIES: CATEGORIES,
    TEMPLATES: TEMPLATES,
    inferCategory: inferCategory,
    normalizeNumber: normalizeNumber,
    parseIngredientLine: parseIngredientLine,
    parseYouTubeDescription: parseYouTubeDescription,
    parseObsidianMarkdown: parseObsidianMarkdown,
    parseCSV: parseCSV
  };

  root.RecipeParser = RecipeParser;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = RecipeParser;
  }
})(typeof window !== "undefined" ? window : globalThis);
