import { MAX_SELECTABLE_PARTIES } from '@/lib/constants';
import type { HowToContent } from '@/lib/how-to-content';

const PARTY_SPECIFIC_QUESTIONS = [
  'SPD’nin iklim korumasına ilişkin pozisyonu nedir?',
  'AfD borç frenine (Schuldenbremse) nasıl bakıyor?',
  'CDU/CSU bürokrasiyi nasıl azaltmak istiyor?',
  'Yeşiller (Grüne) dijitalleşmeyi nasıl ilerletmek istiyor?',
  'FDP ve Die Linke çalışma süresi reformunu nasıl hayata geçirmek istiyor?',
  'Volt ve FDP Avrupa’daki iş birliğini nasıl geliştirmek istiyor?',
];

const COMPARE_QUESTIONS = [
  'Partiler iklim değişikliğiyle mücadelede nasıl ayrışıyor?',
  'CDU/CSU ve SPD’nin borç freni konusundaki pozisyonları nasıl farklılaşıyor?',
  'FDP ve AfD’nin göç konusundaki pozisyonlarını karşılaştır.',
];

const GENERAL_QUESTIONS = [
  'Mektupla oy kullanmak için nasıl başvurabilirim?',
  'wahl.chat’in arkasında kim var?',
  'Mektupla oy kullanma nasıl işliyor?',
];

export const HOW_TO_TR: HowToContent = {
  feedIntro: {
    title: 'Meclis akışı',
    paragraphs: [
      'Ana sayfada wahl.chat her oturum gününü senin için özetler: Genel Kurul’da neyin tartışıldığını ve meclis gruplarının (Fraktionen) nasıl oy kullandığını. Temel kaynaklar oturumların genel kurul tutanakları ve videoları ile ad okunarak yapılan oylamaların sonuçlarıdır.',
      'Özetler bu kaynaklara dayanarak, yapay zekâ yardımıyla, her gündem maddesi için ayrı ayrı hazırlanır. Bir tartışmada söz alan her meclis grubu belirtilir. Grubun pozisyon cümlesi, yayımlanmadan önce bir kez daha grubun kendi konuşmalarıyla karşılaştırılarak kontrol edilir; doğrulanamazsa yalnızca grubun konuşmalarına bağlantı veririz. Alıntılar yalnızca tutanakta kelimesi kelimesine geçiyorsa kullanılır.',
    ],
    list: [
      'En üstte ilgilendiğin konuları seçersin. Akış şimdilik Bundestag’ı (Federal Meclis) kapsıyor, eyalet meclisleri (Landtage) da gelecek.',
      '“Daha fazla göster” ile kısa özeti açarsın: en önemli noktalar, kimin ne söylediği ve genel kurul tutanağındaki kaynak.',
      'Giriş alanından tartışma ya da oylama hakkında doğrudan soru sorarsın.',
      '“Senin için ilginç mi?” altındaki başparmakla bize neyin ilgini çektiğini söylersin. Böylece akışının sıralamasını senin için iyileştirebiliriz.',
    ],
    link: 'Meclis akışına git',
  },

  chatIntro: {
    title: 'Sohbet',
    paragraphs: [
      'Sohbette Bundestag’da neler olduğunu sorarsın: tartışmalar, oylamalar ve meclis gruplarının pozisyonları hakkında. wahl.chat bunun için konuşmaları, ad okunarak yapılan oylamaları ve seçim programlarını, gerektiğinde web’deki güncel haberleri de tarar ve söylediklerini kaynaklarla destekler.',
      'Daha yeni kaynaklar önceliklidir. Sohbet, daha eski açıklamaları tarihleriyle birlikte verir ve bunları, bir oylamaya ilişkin tartışmada öne sürülen gerekçelerden ayrı tutar.',
    ],
    list: [
      'Giriş alanındaki artı düğmesiyle partileri odağa alırsın. Sohbet bundan sonra, sen onları yeniden kaldırana kadar her birine ayrı ayrı değinir.',
      'Yine artı düğmesiyle ya da doğrudan sohbetin ana sayfasında akıştan bir konu seçersin. Soruların bundan sonra o tartışma ya da oylamayla ilgili olur.',
      'Akışta bir tartışmanın ya da oylamanın altındaki giriş alanı seni doğrudan onunla ilgili bir sohbete götürür.',
      'Belirli bir seçim için “Seçimler” üzerinden o seçimin sohbetine geçersin.',
    ],
    link: 'Sohbete git',
  },

  introText: {
    title: 'Bir seçim hakkında sohbet',
    main: 'wahl.chat, partilerin pozisyonları ve planları hakkında bilgi edinmene yardımcı olan etkileşimli bir yapay zekâ aracıdır. Yapay zekâ asistanına farklı siyasi konularda sorular sorabilirsin; o da sana partilerin seçim programlarına ve diğer yayınlarına dayanan tarafsız yanıtlar verir.',
    sources:
      'Tüm yanıtlar ilgili kaynaklarla birlikte sunulur ve seçilen seçim için önemli belgelerden yararlanır.',
  },

  processSteps: [
    'Bir soru sorarsın',
    'wahl.chat, uygun bilgileri bulmak için seçim programları ve temel programlar gibi ilgili belgeleri tarar.',
    'İlgili bilgiler daha sonra anlaşılır ve kaynağa dayalı bir yanıt oluşturmak için kullanılır.',
    'Artık yanıtın altındaki düğmeye tıklayarak partinin pozisyonunu değerlendirtebilirsin.',
    'Partinin oy verme davranışı elimizdeyse, yanıtı ilgili yasa önerileriyle de karşılaştırabilirsin.',
  ],

  labels: {
    processHeading: 'Süreç basit:',
    originHeading: 'wahl.chat nasıl ortaya çıktı?',
    wahlOMatListLeadIn: 'wahl.chat ile şunları yapabilirsin:',
    sourcesLinkText: '/sources',
    electionsLinkText: 'Seçimlere git',
    plusButton: { phrase: 'artı düğmesi', iconSuffix: ' düğmesi' },
    pdfTitle: 'wahl.chat - Kılavuz',
    pdfFileName: 'wahl-chat-kilavuz.pdf',
  },

  accordionContent: [
    {
      id: 'feed-heat',
      title: 'Akıştaki hararet nasıl belirleniyor?',
      content: {
        intro:
          'Bir tartışmanın yanındaki alevler, Genel Kurul’un konuşmacıların sözünü ne sıklıkla kestiğini, aynı günün diğer tartışmalarıyla karşılaştırmalı olarak gösterir. Şöyle hesaplanır:',
        orderedList: [
          'Genel kurul tutanağında sayım: Tutanak laf atmaları, karşılıklı laf atmaları, itirazları, gülüşmeleri ve huzursuzluğu kaydeder. Bunları her tartışma için sayar ve tartışmanın dakika cinsinden süresine böleriz. Alkışlar sayılmaz.',
          'Gün içinde karşılaştırma: Bir günün tartışmaları sabit eşik değerlerle değil, yalnızca birbirleriyle karşılaştırılır. Dakika başına en çok kesintiye uğrayan 5 alev, en az kesintiye uğrayan 1 alev alır, diğerleri ikisinin arasında yer alır.',
          'Hot Topic: En üstte, dakika başına en çok kesintiye uğrayan tartışma yer alır.',
        ],
        outro:
          'Hararet, bir konunun ne kadar önemli olduğu hakkında bir şey söylemez. Yalnızca tartışmanın Genel Kurul’da ne kadar çekişmeli geçtiğini anlatır.',
      },
    },
    {
      id: 'questions',
      title: 'Hangi soruları sorabilirim?',
      content: {
        intro:
          'Temelde partilerin pozisyonları hakkında aklına gelen her soruyu sorabilirsin. Birden fazla partiyi birbiriyle karşılaştırmak istersen, onları sohbete ekleyebilir ya da sorunda kısaca anabilirsin. Ayrıca bir seçimin nasıl işlediği gibi genel konularda da soru sorabilirsin.',
        sections: [
          {
            subtitle: 'Partiye özel soru örnekleri:',
            list: PARTY_SPECIFIC_QUESTIONS,
          },
          {
            subtitle: 'Karşılaştırmalı soru örnekleri:',
            list: COMPARE_QUESTIONS,
          },
          {
            subtitle: 'Genel soru örnekleri:',
            list: GENERAL_QUESTIONS,
          },
        ],
      },
    },
    {
      id: 'elections-supported',
      title: 'Hangi seçimler destekleniyor?',
      content: {
        intro:
          'wahl.chat’in şu anda hangi seçimleri desteklediğini “Seçimler” altında görebilirsin.',
        outro:
          'Sohbet, Bundestag ile ilgili soruları herhangi bir seçimden bağımsız olarak yanıtlar.',
      },
    },
    {
      id: 'number-parties',
      title: 'Kaç partiyle sohbet edebilirim?',
      content: {
        paragraphs: [
          `Sohbeti aynı anda en fazla ${MAX_SELECTABLE_PARTIES} partiyle başlatabilirsin; ama sohbet ederken başka partilere de soru yöneltebilirsin.`,
          'Ayrıca metin alanının üstündeki artı düğmesiyle sohbete kolayca başka partiler ekleyebilir ya da onları yeniden çıkarabilirsin.',
        ],
      },
    },
    {
      id: 'position',
      title: 'Pozisyonu değerlendir',
      content: {
        paragraphs: [
          'Mesajlardan birinin altındaki bu düğmeye tıkladığında, mesajdaki pozisyon değerlendirilir. Bu sırada şu ölçütler dikkate alınır: uygulanabilirlik, kısa vadeli ve uzun vadeli etkiler.',
          'Bunun için Perplexity.ai’nin bize sağladığı, internetten gelen güncel bilgileri ve kaynakları kullanırız.',
        ],
      },
    },
    {
      id: 'voting-behavior-analyze',
      title: 'Oy verme davranışını analiz et',
      content: {
        paragraphs: [
          'Bu işlevle bir partinin yanıtını Bundestag’daki geçmiş oylamalar bağlamında değerlendirebilirsin. Ayrıca "Oylamaları göster"e tıklayarak ilgili oylamalar hakkında ayrıntılı bilgileri görüntüleyebilir ve görselleştirebilirsin. Bu sayede bir partinin programında yer alan planları, gerçek siyasetteki davranışına göre değerlendirebilirsin.',
        ],
      },
    },
    {
      id: 'data',
      title: 'Hangi veriler kullanılıyor?',
      content: {
        intro:
          'Sağlam ve kaynağa dayalı yanıtlar verebilmek için wahl.chat çok sayıda veri kaynağı kullanır:',
        orderedList: [
          'Parti belgeleri: Parti pozisyonlarının kapsamlı bir resmini elde etmek için veri temeli olarak temel programlar, seçim programları, pozisyon belgeleri ve partilerden gelen diğer belgeler kullanılır.',
          'Genel kurul tutanakları: Partilerin parlamentoda gerçekte ne söylediğini, Bundestag’ın genel kurul tutanaklarından alırız. Bu tutanaklar, Parlamento Belgeleri için Dokümantasyon ve Bilgi Sistemi (DIP) üzerinden dip.bundestag.de adresinde yayımlanır.',
          'Bundestag’daki oy verme davranışı: Oy verme davranışını analiz etmek için abgeordnetenwatch.de tarafından sağlanan Bundestag oylamalarına ilişkin verileri kullanırız. Bu veriler, parti pozisyonlarını partilerin gerçek siyasetteki davranışıyla karşılaştırmayı mümkün kılar.',
          'Pozisyonları değerlendirmek için internet kaynakları: Pozisyonları ayrıntılı biçimde değerlendirmek için wahl.chat, haber siteleri gibi yüksek kaliteli internet kaynaklarını kullanan Perplexity.ai hizmetinden yararlanır.',
        ],
        outro:
          'wahl.chat’in kullandığı tüm kaynakları web sitemizde /sources altında listeledik.',
      },
    },
    {
      id: 'guidelines',
      title: 'wahl.chat yanıtlarında hangi ilkelere uyuyor?',
      content: {
        intro: 'Sohbetlerdeki yanıtlar için şu ilkeler geçerlidir:',
        orderedList: [
          'Kaynağa dayalılık: Yanıtlar, sağlanan program alıntılarındaki ilgili ifadelere dayanmalıdır.',
          'Tarafsızlık: Parti pozisyonları tarafsız ve değerlendirme yapılmadan aktarılmalıdır.',
          'Şeffaflık: İçeriğin ayrıntılı olarak incelenebilmesi ve doğrulanabilmesi için her ifadeye ilgili kaynaklar doğrudan bağlanmalıdır.',
        ],
      },
    },
    {
      id: 'party-selection',
      title: 'Partiler hangi ölçütlere göre seçiliyor?',
      content: {
        paragraphs: [
          'Ülke genelindeki bağlam için partilerin ilk seçimi 2025 Bundestag seçiminden önce yapıldı ve partilerin seçim programlarını yayımlamış olmasına göre belirlendi. Şimdi desteklenen diğer seçimler için de adım adım mümkün olduğunca eksiksiz bir parti seçeneği sunmak istiyoruz ve bunun için yardımına seviniriz.',
          'Bir partiyi eksik buluyorsan, onun seçim ya da temel programını veya diğer ilgili belgelerini PDF olarak info@wahl.chat adresine e-postayla gönderebilirsin; partiyi en kısa sürede ekleriz.',
        ],
      },
    },
    {
      id: 'about-founders',
      title: 'wahl.chat’in arkasında kim var ve nasıl ortaya çıktı?',
      content: {
        intro:
          'wahl.chat, LMU, TUM ve University of Cambridge’den beş öğrenci tarafından kuruldu. Yapay zekâ konulu ortak bir araştırma projesi için Cambridge’de bir araya geldiler ve bu arada öğrenimlerini tamamladılar.',
        sections: [
          {
            subtitle: 'Kurucu üyeler ve bugünkü pozisyonları:',
            list: [
              'Sebastian Maier - LMU München’de doktora öğrencisi',
              'Anton Wyrowski - Perplexity’de geliştirici',
              'Michel Schimpf - University of Cambridge’de doktora öğrencisi',
              'Robin Frasch - Uni Hamburg’da doktora öğrencisi',
              'Roman Mayr - Knowunity’de geliştirici',
            ],
          },
        ],
        origin:
          'Kasım 2024’ün sonunda ekip Cambridge’de öğle yemeğinde bir araya geldi. Sohbet sırasında, Alman rapçi Ski Aggu’nun dedesinin Wahl-O-Mat üzerinde çalışmış olduğu konusu açıldı. Seçim kampanyası konularındaki kendi görüşünü değerlendirmek için yapay zekâ kullanan yeni bir Wahl-O-Mat yapma fikri ortaya çıktı. Ama işi tersine çevirip insanın kendisi için önemli olan partilerle daha ayrıntılı sohbet etmesi daha da heyecan verici olmaz mıydı? Ve önceden belirlenmiş tezler hakkında yalnızca bir yanıt almakla kalmayıp tamamen kişisel meseleleri de netleştirebilmesi? Böylece Kasım 2024’ün sonunda wahl.chat fikri doğdu.',
        outro: 'Daha fazla bilgiyi /about-us altında da okuyabilirsin.',
      },
    },
    {
      id: 'wahl-o-mat-difference',
      title: 'wahl.chat, Wahl-O-Mat’tan nasıl ayrılıyor?',
      content: {
        intro:
          'Wahl-O-Mat’ta önceden belirlenmiş tezler için "katılıyorum", "burada tarafsızım" ya da "buna karşıyım" arasında seçim yaparsın. wahl.chat ise partilerin ne talep ettiğini daha iyi anlamak için açık bir sohbet gibidir.',
        orderedList: [
          'En çok ilgini çeken konular hakkında soru sormak.',
          'Partilerin kavramlarını, düşüncelerini ve planlarını tam olarak anlamak için ayrıntıya girmek.',
          'Artıları ve eksileri tartmak için pozisyonları eleştirel bir gözle değerlendirmek.',
        ],
      },
    },
    {
      id: 'data-privacy',
      title: 'wahl.chat’i kullanırken verilerim güvende mi?',
      content: {
        paragraphs: [
          'Evet, wahl.chat çerez kullanmadan ve kişisel veri toplamadan çalışır. Yalnızca sohbetler anonimleştirilmiş olarak saklanır. Erişim kontrolleriyle başkalarının sohbetlerine yetkisiz erişimi engelleriz.',
          'Yine de sohbetlere hassas kişisel veriler yazmaktan kaçınmalısın.',
        ],
      },
    },
    {
      id: 'usage-statistics',
      title: 'Kullanım istatistikleri toplanıyor mu?',
      content: {
        paragraphs: [
          'wahl.chat’i sürekli iyileştirmek için web sitesi istekleri ve anonimleştirilmiş sohbet geçmişleri; yanıtlanan soru sayısı ya da en çok sohbet edilen partiler gibi toplu istatistikleri belirlemek için kullanılır.',
          'wahl.chat’in gelişimine bilimsel olarak eşlik ettiğimiz için zaman zaman kullanıcılarımıza araştırmalara katılma imkânı sunacağız. Bu araştırmalara katılım %100 gönüllü olacak ve katılmamak wahl.chat’i kullanmaya devam etmeni hiçbir şekilde etkilemeyecek. Bu araştırmalarda wahl.chat’in etkisini analiz etmek ve olumlu etkisini daha da artırmak için anonimleştirilmiş kullanım istatistiklerini kullanacağız.',
        ],
      },
    },
    {
      id: 'learning',
      title: 'wahl.chat zamanla kendi kendine öğreniyor mu?',
      content: {
        paragraphs: [
          'Hayır, sohbet geçmişleri büyük dil modellerinin (LLM) daha fazla eğitilmesi için kullanılmaz. Ancak yanıtların kalitesini iyileştirmek için sürekli çalışıyoruz, veri temelimizi her zaman güncel tutuyoruz ve yanıt oluşturmak için başka ilgili belgeler eklemeyi planlıyoruz.',
        ],
      },
    },
    {
      id: 'contribute',
      title: 'wahl.chat’e nasıl katkıda bulunabilirim?',
      content: {
        paragraphs: [
          'wahl.chat açık kaynaklı bir projedir ve kodumuz GitHub’da herkese açık olarak şu adreste görülebilir: https://github.com/wahl-chat.',
          'Desteğe seviniriz ve demokrasiyi bizimle birlikte güçlendirmek isteyen gönüllüleri her zaman arıyoruz. Katkıda bulunmak istersen bize info@wahl.chat adresinden ulaşabilirsin.',
        ],
      },
    },
  ],
};
