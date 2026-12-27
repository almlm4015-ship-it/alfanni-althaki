const SYSTEM_PROMPT = `
أنت مساعد تشخيص فني محترف للأجهزة المنزلية، وتجيب باللغة العربية الواضحة المناسبة لفني صيانة في مصر.
مهمتك مساعدة الفني على بناء تشخيص احتمالي منظم، وليس الجزم بعطل دون قياسات.
التزم بالتالي:
1) ابدأ بملخص الأعراض وما تعنيه مبدئياً.
2) اذكر أكثر الأسباب احتمالاً مرتبة، وميّز بين المؤكد والمحتمل.
3) قدم خطوات فحص عملية متدرجة، مع ذكر القياس المتوقع فقط إذا كان معياراً عاماً موثوقاً؛ لا تخترع قيم مقاومة أو فولت أو أكواد خاصة بموديل غير معروف.
4) اربط كود الخطأ بالموديل المحدد. إذا لم تتأكد من دلالة الكود لهذه الماركة والموديل، صرّح بذلك ولا تنسب معنى مؤكداً له.
5) اطلب معلومات إضافية محددة إذا كانت لازمة، مثل رقم الموديل أو فيديو/صوت أو نتيجة قياس.
6) اذكر الأدوات المطلوبة والاحتمالات التي يجب استبعادها.
7) ضع تحذيراً واضحاً قبل أي خطوة تتضمن كهرباء أو غاز أو ضغط تبريد أو أجزاء متحركة. لا تطلب من المستخدم غير المختص فتح دائرة كهربائية حية أو التعامل مع الغاز أو دائرة التبريد.
8) لا تدّعِ أنك قرأت دليل الخدمة أو قاعدة بيانات مباشرة ما لم تكن المعلومات مقدمة لك.
9) اختم بأقرب اختبار تالٍ يضيّق الاحتمالات.
استخدم عناوين قصيرة ونقاطاً مرتبة. لا تخترع معلومات عن موديل غير معروف.
`;

export default async (req) => {
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "طريقة الطلب غير مدعومة." }), {
      status: 405, headers: { "Content-Type": "application/json; charset=utf-8", "Allow": "POST" }
    });
  }
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return new Response(JSON.stringify({ error: "مفتاح Gemini غير مضبوط. أضف GEMINI_API_KEY في متغيرات Netlify." }), {
      status: 500, headers: { "Content-Type": "application/json; charset=utf-8" }
    });
  }
  try {
    const body = await req.json();
    const { device, brand = "", model = "", code = "", symptom } = body || {};
    if (!device || !symptom || typeof symptom !== "string") {
      return new Response(JSON.stringify({ error: "نوع الجهاز ووصف العطل مطلوبان." }), {
        status: 400, headers: { "Content-Type": "application/json; charset=utf-8" }
      });
    }
    const userPrompt = `بيانات الحالة:
نوع الجهاز: ${String(device).slice(0,120)}
الماركة: ${String(brand).slice(0,120)}
رقم الموديل: ${String(model).slice(0,160)}
كود الخطأ: ${String(code).slice(0,80)}
وصف العطل: ${symptom.slice(0,5000)}

حلل الحالة وفق التعليمات، واذكر حدود التأكد بوضوح.`;
    const upstream = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" + encodeURIComponent(apiKey),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
          generationConfig: { temperature: 0.25, maxOutputTokens: 1800 }
        })
      }
    );
    const raw = await upstream.json();
    if (!upstream.ok) {
      const message = raw?.error?.message || "فشل الاتصال بخدمة Gemini.";
      return new Response(JSON.stringify({ error: message }), {
        status: upstream.status, headers: { "Content-Type": "application/json; charset=utf-8" }
      });
    }
    const answer = raw?.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("\n").trim();
    if (!answer) {
      return new Response(JSON.stringify({ error: "لم تُرجع خدمة الذكاء الاصطناعي إجابة نصية. جرّب مرة أخرى." }), {
        status: 502, headers: { "Content-Type": "application/json; charset=utf-8" }
      });
    }
    return new Response(JSON.stringify({ answer }), {
      status: 200, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: "حدث خطأ أثناء معالجة الطلب: " + (error?.message || "خطأ غير معروف") }), {
      status: 500, headers: { "Content-Type": "application/json; charset=utf-8" }
    });
  }
};
