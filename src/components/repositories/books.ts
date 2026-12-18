// repositories — the library: the books worth reading for the work we do, by shelf. Pure, so node tests it.
// Each book has one folder on the CDN, named by its slug: `kun/library/<slug>/`. `cover.webp` is there now and `book.pdf` is
// the place for the book itself, kept for a copy we may share. A slug never changes; moving a book to another shelf moves
// no file. What each cover was made from is in books.lock.json.
import type { Copy } from "./config.ts"

export interface Book {
  slug: string
  title: string
  author: string
  /** What to read it for, in one line. */
  why: Copy
  /** No cover was found: the jacket is drawn with the title on it. */
  bare?: true
  /** `book.pdf` is in its folder. */
  pdf?: true
}

export interface Shelf {
  id: string
  name: Copy
  books: Book[]
}

const LIBRARY = "https://cdn.databayt.org/kun/library"

/** The address of a file in a book's folder. */
export const bookFile = (slug: string, file: "cover.webp" | "book.pdf"): string => `${LIBRARY}/${slug}/${file}`

const b = (slug: string, title: string, author: string, en: string, ar: string, more: Pick<Book, "bare" | "pdf"> = {}): Book => ({ slug, title, author, why: { en, ar }, ...more })

export const SHELVES: Shelf[] = [
  {
    id: "marketing",
    name: { en: "Marketing", ar: "التسويق" },
    books: [
      b("obviously-awesome", "Obviously Awesome", "April Dunford", "Say what the product is so the right buyer gets it at once", "قل ما هو المنتج بحيث يفهمه المشتري المناسب فورًا"),
      b("positioning", "Positioning", "Al Ries, Jack Trout", "Own one idea in the customer's mind", "امتلك فكرة واحدة في ذهن العميل"),
      b("influence", "Influence", "Robert B. Cialdini", "Why people say yes, and how to use it honestly", "لماذا يقول الناس نعم، وكيف نستخدم ذلك بأمانة"),
      b("this-is-marketing", "This Is Marketing", "Seth Godin", "Serve the smallest group that can sustain you", "اخدم أصغر جمهور يكفي لاستمرارك"),
      b("building-a-storybrand", "Building a StoryBrand", "Donald Miller", "The customer is the hero; the brand is the guide", "العميل هو البطل والعلامة هي المرشد"),
      b("how-brands-grow", "How Brands Grow", "Byron Sharp", "What the evidence says about growth: reach beats loyalty", "ما تقوله الأدلة عن النمو: الوصول قبل الولاء"),
      b("contagious", "Contagious", "Jonah Berger", "Six reasons a thing gets passed on", "ستة أسباب تجعل الشيء ينتشر"),
      b("made-to-stick", "Made to Stick", "Chip Heath, Dan Heath", "Make an idea that people remember", "اصنع فكرة يتذكرها الناس"),
      b("ogilvy-on-advertising", "Ogilvy on Advertising", "David Ogilvy", "Research first, then copy that sells", "ابحث أولًا، ثم اكتب نصًا يبيع"),
      b("hooked", "Hooked", "Nir Eyal", "How a product becomes a habit", "كيف يصبح المنتج عادة"),
    ],
  },
  {
    id: "sales",
    name: { en: "Sales", ar: "المبيعات" },
    books: [
      b("founding-sales", "Founding Sales", "Peter R. Kazanjy", "The first sales, made by the founder", "أول المبيعات التي يقوم بها المؤسس بنفسه"),
      b("spin-selling", "SPIN Selling", "Neil Rackham", "The questions that lead a large sale", "الأسئلة التي تقود الصفقات الكبيرة"),
      b("the-challenger-sale", "The Challenger Sale", "Matthew Dixon, Brent Adamson", "Teach the buyer something they did not know", "علّم المشتري شيئًا لم يكن يعرفه"),
      b("never-split-the-difference", "Never Split the Difference", "Chris Voss, Tahl Raz", "Negotiate by listening", "التفاوض بالإنصات"),
      b("gap-selling", "Gap Selling", "Keenan", "Sell the distance between today and what they want", "بِع المسافة بين حالهم اليوم وما يريدونه"),
      b("predictable-revenue", "Predictable Revenue", "Aaron Ross, Marylou Tyler", "Separate finding leads from closing them", "افصل إيجاد العملاء عن إتمام الصفقات"),
      b("the-sales-acceleration-formula", "The Sales Acceleration Formula", "Mark Roberge", "Hire, train and measure a sales team with numbers", "وظّف فريق المبيعات ودرّبه وقِسه بالأرقام"),
      b("fanatical-prospecting", "Fanatical Prospecting", "Jeb Blount", "Keep the pipeline full every day", "أبقِ قائمة الفرص ممتلئة كل يوم"),
      b("100m-offers", "$100M Offers", "Alex Hormozi", "An offer so good that price stops being the question", "عرض قوي لا يعود معه السعر هو السؤال"),
      b("to-sell-is-human", "To Sell Is Human", "Daniel H. Pink", "Everyone on the team sells; how to do it well", "كل فرد في الفريق يبيع؛ وكيف يُحسن ذلك"),
    ],
  },
  {
    id: "business",
    name: { en: "Business and leadership", ar: "الأعمال والقيادة" },
    books: [
      b("high-output-management", "High Output Management", "Andrew S. Grove", "A manager's output is the team's output", "إنتاج المدير هو إنتاج فريقه"),
      b("the-hard-thing-about-hard-things", "The Hard Thing About Hard Things", "Ben Horowitz", "The calls with no good option", "القرارات التي لا خيار جيدًا فيها"),
      b("working-backwards", "Working Backwards", "Colin Bryar, Bill Carr", "Write the announcement before you build", "اكتب الإعلان قبل أن تبني"),
      b("ceo-excellence", "CEO Excellence", "Carolyn Dewar, Scott Keller, Vikram Malhotra", "The six parts of the job of a chief executive", "الأجزاء الستة لعمل الرئيس التنفيذي"),
      b("traction-eos", "Traction", "Gino Wickman", "A weekly rhythm that keeps a small company on track", "إيقاع أسبوعي يُبقي الشركة الصغيرة على المسار"),
      b("good-to-great", "Good to Great", "Jim Collins", "First who, then what", "من معك أولًا، ثم ماذا ستفعلون"),
      b("the-effective-executive", "The Effective Executive", "Peter F. Drucker", "Know where your time goes", "اعرف أين يذهب وقتك"),
      b("measure-what-matters", "Measure What Matters", "John Doerr", "Goals with results that can be counted", "أهداف بنتائج يمكن عدّها"),
      b("the-five-dysfunctions-of-a-team", "The Five Dysfunctions of a Team", "Patrick Lencioni", "Trust comes before results", "الثقة قبل النتائج"),
      b("no-rules-rules", "No Rules Rules", "Reed Hastings, Erin Meyer", "Strong people, open talk, few controls", "أشخاص أقوياء وصراحة وقيود قليلة"),
      b("7-powers", "7 Powers", "Hamilton Helmer", "What keeps a good business from being copied", "ما يحمي العمل الجيد من التقليد"),
      b("thinking-in-bets", "Thinking in Bets", "Annie Duke", "Judge the decision, not only how it turned out", "احكم على القرار لا على نتيجته وحدها"),
    ],
  },
  {
    id: "startups",
    name: { en: "Startups", ar: "الشركات الناشئة" },
    books: [
      b("the-mom-test", "The Mom Test", "Rob Fitzpatrick", "Ask questions nobody can be polite about", "اطرح أسئلة لا مجال فيها للمجاملة"),
      b("the-lean-startup", "The Lean Startup", "Eric Ries", "Test the riskiest guess first", "اختبر أكثر الافتراضات خطورة أولًا"),
      b("zero-to-one", "Zero to One", "Peter Thiel, Blake Masters", "Build what nobody else is building", "ابنِ ما لا يبنيه غيرك"),
      b("crossing-the-chasm", "Crossing the Chasm", "Geoffrey A. Moore", "Win one narrow market before the next", "اكسب سوقًا ضيقة قبل التي تليها"),
      b("traction", "Traction", "Gabriel Weinberg, Justin Mares", "Nineteen ways to reach customers, tried one at a time", "تسع عشرة طريقة للوصول إلى العملاء، تُجرَّب واحدة تلو الأخرى"),
      b("the-cold-start-problem", "The Cold Start Problem", "Andrew Chen", "How a network gets its first users", "كيف تجد الشبكة أول مستخدميها"),
      b("competing-against-luck", "Competing Against Luck", "Clayton M. Christensen", "The job a customer hires a product to do", "المهمة التي يستعين العميل بالمنتج لإنجازها"),
      b("the-innovators-dilemma", "The Innovator's Dilemma", "Clayton M. Christensen", "Why leaders miss what comes next", "لماذا يفوّت الكبار ما هو قادم"),
      b("rework", "Rework", "Jason Fried, David Heinemeier Hansson", "Small, calm and profitable", "صغيرة وهادئة ورابحة"),
      b("inside-out", "رائد الأعمال Inside Out", "محمد حسام خضر", "Starting a company and dividing it, from our own region", "تأسيس الشركة وتقسيم الحصص من واقع منطقتنا", { bare: true }),
    ],
  },
  {
    id: "product",
    name: { en: "Product and engineering", ar: "المنتج والهندسة" },
    books: [
      b("inspired", "Inspired", "Marty Cagan", "How good product teams work", "كيف تعمل فرق المنتجات الجيدة"),
      b("continuous-discovery-habits", "Continuous Discovery Habits", "Teresa Torres", "Talk to a customer every week", "تحدّث إلى عميل كل أسبوع"),
      b("dont-make-me-think", "Don't Make Me Think", "Steve Krug", "A screen should explain itself", "الشاشة يجب أن تشرح نفسها"),
      b("the-design-of-everyday-things", "The Design of Everyday Things", "Don Norman", "When people get it wrong, the design is wrong", "حين يخطئ الناس فالخطأ في التصميم"),
      b("the-pragmatic-programmer", "The Pragmatic Programmer", "David Thomas, Andrew Hunt", "The habits behind code that lasts", "العادات وراء الشيفرة التي تدوم"),
      b("designing-data-intensive-applications", "Designing Data-Intensive Applications", "Martin Kleppmann", "How data systems work and fail", "كيف تعمل أنظمة البيانات وكيف تتعطل"),
      b("accelerate", "Accelerate", "Nicole Forsgren, Jez Humble, Gene Kim", "What fast, stable teams measure", "ما تقيسه الفرق السريعة المستقرة"),
      b("working-in-public", "Working in Public", "Nadia Eghbal", "What it takes to look after open source", "ما يتطلبه الاعتناء بالمشاريع المفتوحة"),
    ],
  },
  {
    id: "schools",
    name: { en: "Schools and our economy", ar: "المدارس واقتصادنا" },
    books: [
      b("make-it-stick", "Make It Stick", "Peter C. Brown, Henry L. Roediger, Mark A. McDaniel", "How learning lasts: recall, spacing, mixing", "كيف يبقى ما نتعلمه: الاسترجاع والتباعد والتنويع"),
      b("why-dont-students-like-school", "Why Don't Students Like School?", "Daniel T. Willingham", "What a teacher should know about the mind", "ما ينبغي أن يعرفه المعلم عن العقل"),
      b("visible-learning", "Visible Learning", "John Hattie", "What works in a classroom, ranked by evidence", "ما ينجح في الصف، مرتبًا بالأدلة"),
      b("an-introduction-to-islamic-finance", "An Introduction to Islamic Finance", "Zamir Iqbal, Abbas Mirakhor", "The contracts our sharing model rests on", "العقود التي يقوم عليها نموذجنا التشاركي"),
      b("qass-al-haqq", "قص الحق", "جميل أكبر", "Rights and ownership, the root of our share economy", "الحقوق والملكية، أصل اقتصادنا التشاركي", { bare: true }),
    ],
  },
]
