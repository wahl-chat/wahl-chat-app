import { MAX_SELECTABLE_PARTIES } from '@/lib/constants';
import type { HowToContent } from '@/lib/how-to-content';

const PARTY_SPECIFIC_QUESTIONS = [
  'Jakie jest stanowisko SPD w sprawie ochrony klimatu?',
  'Jak AfD odnosi się do hamulca zadłużenia (Schuldenbremse)?',
  'Jak CDU/CSU chce ograniczyć biurokrację?',
  'Jak Zieloni chcą przyspieszyć cyfryzację?',
  'Jak FDP i Die Linke chcą przeprowadzić reformę czasu pracy?',
  'Jak Volt i FDP chcą poprawić współpracę europejską?',
];

const COMPARE_QUESTIONS = [
  'Czym różnią się partie w walce ze zmianami klimatu?',
  'Czym różnią się stanowiska CDU/CSU i SPD w sprawie hamulca zadłużenia?',
  'Porównaj stanowiska FDP i AfD w sprawie migracji.',
];

const GENERAL_QUESTIONS = [
  'Jak mogę złożyć wniosek o głosowanie korespondencyjne?',
  'Kto stoi za wahl.chat?',
  'Jak działa głosowanie korespondencyjne?',
];

export const HOW_TO_PL: HowToContent = {
  feedIntro: {
    title: 'Feed parlamentarny',
    paragraphs: [
      'Na stronie startowej wahl.chat podsumowuje dla ciebie każdy dzień posiedzeń: o czym debatowano na sali plenarnej i jak głosowały frakcje parlamentarne. Podstawą są stenogramy i nagrania wideo z posiedzeń plenarnych oraz wyniki głosowań imiennych.',
      'Podsumowania powstają na podstawie tych źródeł z pomocą AI, osobno dla każdego punktu porządku obrad. Wymieniona zostaje każda frakcja, która zabrała głos w debacie. Zdanie opisujące jej stanowisko jest przed publikacją jeszcze raz sprawdzane z jej własnymi wystąpieniami; jeśli nie da się go potwierdzić, podajemy tylko linki do jej wystąpień. Cytaty przytaczamy tylko wtedy, gdy dosłownie znajdują się w stenogramie.',
    ],
    list: [
      'U góry wybierasz tematy, które cię interesują. Na razie feed obejmuje Bundestag (niemiecki parlament federalny), parlamenty krajów związkowych (Landtage) dołączą później.',
      '„Pokaż więcej” otwiera skrót: najważniejsze punkty, kto co powiedział i źródło w stenogramie posiedzenia.',
      'W polu wpisywania zadajesz pytania bezpośrednio o debatę lub głosowanie.',
      'Kciukiem przy „Interesujące dla ciebie?” dajesz nam znać, co cię interesuje. Dzięki temu możemy poprawić dla ciebie kolejność twojego feedu.',
    ],
    link: 'Przejdź do feedu parlamentarnego',
  },

  chatIntro: {
    title: 'Czat',
    paragraphs: [
      'W czacie pytasz o to, co dzieje się w Bundestagu: o debaty, głosowania i stanowiska frakcji. wahl.chat przeszukuje w tym celu wystąpienia, głosowania imienne i programy wyborcze, w razie potrzeby także aktualne doniesienia w sieci, i popiera swoje wypowiedzi źródłami.',
      'Nowsze źródła mają pierwszeństwo. Starsze wypowiedzi czat podaje z datą i oddziela je od powodów, które w debacie podano dla danego głosowania.',
    ],
    list: [
      'Przyciskiem plusa przy polu wpisywania wybierasz partie, na których skupia się czat. Czat odnosi się wtedy do każdej z nich, dopóki ich nie usuniesz.',
      'Również przyciskiem plusa albo bezpośrednio na stronie startowej czatu wybierasz temat z feedu. Twoje pytania dotyczą wtedy tej debaty lub tego głosowania.',
      'W feedzie pole wpisywania pod debatą lub głosowaniem prowadzi cię prosto do czatu na ten temat.',
      'Aby rozmawiać o konkretnych wyborach, przejdź przez „Wybory” do czatu o tych wyborach.',
    ],
    link: 'Przejdź do czatu',
  },

  introText: {
    title: 'Czat o wyborach',
    main: 'wahl.chat to interaktywne narzędzie AI, które pomaga ci dowiedzieć się, jakie stanowiska i plany mają partie. Możesz zadawać asystentowi AI pytania na różne tematy polityczne, a on udziela ci neutralnych odpowiedzi na podstawie programów wyborczych i innych publikacji partii.',
    sources:
      'Wszystkie odpowiedzi są opatrzone odpowiednimi źródłami i korzystają z dokumentów istotnych dla wybranych wyborów.',
  },

  processSteps: [
    'Zadajesz pytanie',
    'wahl.chat przeszukuje istotne dokumenty, takie jak programy wyborcze i programy ideowe partii, aby znaleźć potrzebne informacje.',
    'Te informacje są następnie wykorzystywane do wygenerowania zrozumiałej odpowiedzi opartej na źródłach.',
    'Możesz teraz osadzić stanowisko partii w kontekście, klikając przycisk pod odpowiedzią.',
    'Jeśli mamy dane o tym, jak partia głosowała, możesz też porównać odpowiedź z odpowiednimi projektami ustaw.',
  ],

  labels: {
    processHeading: 'Proces jest prosty:',
    originHeading: 'Jak powstał wahl.chat?',
    wahlOMatListLeadIn: 'W wahl.chat można:',
    sourcesLinkText: '/sources',
    electionsLinkText: 'Przejdź do wyborów',
    plusButton: { phrase: 'plusa', iconSuffix: '' },
    pdfTitle: 'wahl.chat - Instrukcja',
    pdfFileName: 'wahl-chat-instrukcja.pdf',
  },

  accordionContent: [
    {
      id: 'feed-heat',
      title: 'Jak powstaje ocena zażartości debat w feedzie?',
      content: {
        intro:
          'Płomienie obok debaty pokazują, jak często sala plenarna przerywała osobom przemawiającym, w porównaniu z innymi debatami tego samego dnia. Powstają w następujący sposób:',
        orderedList: [
          'Liczenie w stenogramie: Stenogram odnotowuje okrzyki z sali, okrzyki w odpowiedzi, sprzeciw, śmiech i poruszenie. Zliczamy je dla każdej debaty i dzielimy przez jej długość w minutach. Oklaski nie są liczone.',
          'Porównanie w obrębie dnia: Debaty z jednego dnia porównujemy tylko ze sobą nawzajem, a nie ze stałymi progami. Ta z największą liczbą przerwań na minutę ma 5 płomieni, ta z najmniejszą 1 płomień, wszystkie pozostałe mieszczą się pomiędzy.',
          'Hot Topic: Na samej górze znajduje się debata z największą liczbą przerwań na minutę.',
        ],
        outro:
          'Zażartość nie mówi nic o tym, jak ważny jest dany temat. Opisuje jedynie, jak kontrowersyjnie przebiegała debata na sali plenarnej.',
      },
    },
    {
      id: 'questions',
      title: 'Jakie pytania mogę zadawać?',
      content: {
        intro:
          'Zasadniczo możesz zadawać wszystkie pytania, jakie masz na temat stanowisk partii. Jeśli chcesz porównać kilka partii, możesz dodać je do czatu albo po prostu wspomnieć o nich w pytaniu. Możesz też zadawać pytania na tematy ogólne, na przykład o przebieg wyborów.',
        sections: [
          {
            subtitle: 'Przykłady pytań o konkretne partie:',
            list: PARTY_SPECIFIC_QUESTIONS,
          },
          {
            subtitle: 'Przykłady pytań porównawczych:',
            list: COMPARE_QUESTIONS,
          },
          {
            subtitle: 'Przykłady pytań ogólnych:',
            list: GENERAL_QUESTIONS,
          },
        ],
      },
    },
    {
      id: 'elections-supported',
      title: 'Które wybory są obsługiwane?',
      content: {
        intro:
          'Które wybory wahl.chat obecnie obsługuje, zobaczysz w sekcji „Wybory”.',
        outro: 'Na pytania o Bundestag czat odpowiada niezależnie od wyborów.',
      },
    },
    {
      id: 'number-parties',
      title: 'Z iloma partiami mogę czatować?',
      content: {
        paragraphs: [
          `Możesz rozpocząć czat z maksymalnie ${MAX_SELECTABLE_PARTIES} partiami jednocześnie, ale w trakcie rozmowy możesz też zwracać się do kolejnych partii.`,
          'Poza tym w prosty sposób dodasz kolejne partie do czatu lub je z niego usuniesz za pomocą przycisku plusa nad polem tekstowym.',
        ],
      },
    },
    {
      id: 'position',
      title: 'Osadź stanowisko w kontekście',
      content: {
        paragraphs: [
          'Gdy klikniesz ten przycisk pod jedną z wiadomości, stanowisko przedstawione w wiadomości zostanie osadzone w kontekście. Uwzględniane są przy tym następujące kryteria: wykonalność oraz skutki krótko- i długoterminowe.',
          'Korzystamy przy tym z aktualnych informacji i źródeł z internetu, które udostępnia nam Perplexity.ai.',
        ],
      },
    },
    {
      id: 'voting-behavior-analyze',
      title: 'Analizuj sposób głosowania',
      content: {
        paragraphs: [
          'Dzięki tej funkcji możesz osadzić odpowiedź partii w kontekście wcześniejszych głosowań w Bundestagu. Ponadto po kliknięciu „Pokaż głosowania” możesz wyświetlić i zwizualizować szczegółowe informacje o odpowiednich głosowaniach. Pozwala to ocenić plany partii zapisane w jej programie na tle jej rzeczywistych działań politycznych.',
        ],
      },
    },
    {
      id: 'data',
      title: 'Jakie dane są wykorzystywane?',
      content: {
        intro:
          'Aby udzielać rzetelnych odpowiedzi opartych na źródłach, wahl.chat korzysta z wielu źródeł danych:',
        orderedList: [
          'Dokumenty partyjne: Jako bazę danych wykorzystujemy programy ideowe, programy wyborcze, dokumenty programowe i inne dokumenty pochodzące od partii, aby uzyskać pełny obraz stanowisk partii.',
          'Stenogramy posiedzeń plenarnych: To, co partie rzeczywiście powiedziały w parlamencie, czerpiemy ze stenogramów posiedzeń plenarnych Bundestagu, udostępnianych przez system dokumentacji i informacji o materiałach parlamentarnych (Dokumentations- und Informationssystem für Parlamentsmaterialien, DIP) pod adresem dip.bundestag.de.',
          'Sposób głosowania w Bundestagu: Do analizy sposobu głosowania wykorzystujemy dane o głosowaniach w Bundestagu udostępniane przez abgeordnetenwatch.de. Dzięki tym danym można porównać stanowiska partii z ich rzeczywistymi działaniami politycznymi.',
          'Źródła internetowe do osadzania stanowisk w kontekście: Do zniuansowanego osadzania stanowisk w kontekście wahl.chat korzysta z usługi Perplexity.ai, która wykorzystuje wysokiej jakości źródła internetowe, takie jak serwisy informacyjne.',
        ],
        outro:
          'Wszystkie źródła, z których korzysta wahl.chat, wymieniliśmy na naszej stronie pod adresem /sources.',
      },
    },
    {
      id: 'guidelines',
      title: 'Jakimi zasadami kieruje się wahl.chat w swoich odpowiedziach?',
      content: {
        intro: 'Odpowiedzi w czatach podlegają następującym zasadom:',
        orderedList: [
          'Oparcie na źródłach: Odpowiedzi mają opierać się na istotnych wypowiedziach z udostępnionych fragmentów programów.',
          'Neutralność: Stanowiska partii mają być przedstawiane neutralnie i bez oceniania.',
          'Przejrzystość: Do każdej wypowiedzi mają być bezpośrednio podlinkowane odpowiednie źródła, aby umożliwić szczegółowe zapoznanie się z treścią i jej sprawdzenie.',
        ],
      },
    },
    {
      id: 'party-selection',
      title: 'Według jakich kryteriów wybierane są partie?',
      content: {
        paragraphs: [
          'Pierwotny wybór partii w kontekście ogólnokrajowym został dokonany przed wyborami do Bundestagu w 2025 roku i opierał się na tym, czy opublikowały one programy wyborcze. Teraz chcemy stopniowo oferować możliwie pełny wybór partii także dla pozostałych obsługiwanych wyborów i chętnie skorzystamy przy tym z twojej pomocy.',
          'Jeśli brakuje ci jakiejś partii, napisz do nas e-mail na adres info@wahl.chat z jej programem wyborczym lub ideowym albo innymi istotnymi dokumentami w formacie PDF, a dodamy ją tak szybko, jak to możliwe.',
        ],
      },
    },
    {
      id: 'about-founders',
      title: 'Kto stoi za wahl.chat i jak do tego doszło?',
      content: {
        intro:
          'wahl.chat założyło pięcioro studentów LMU, TUM i University of Cambridge. Spotkali się w Cambridge przy wspólnym projekcie badawczym na temat AI i od tego czasu ukończyli już studia.',
        sections: [
          {
            subtitle: 'Członkowie założyciele i ich obecne stanowiska:',
            list: [
              'Sebastian Maier - doktorant na LMU w Monachium',
              'Anton Wyrowski - programista w Perplexity',
              'Michel Schimpf - doktorant na University of Cambridge',
              'Robin Frasch - doktorant na Uniwersytecie w Hamburgu',
              'Roman Mayr - programista w Knowunity',
            ],
          },
        ],
        origin:
          'Pod koniec listopada 2024 roku zespół siedział razem przy obiedzie w Cambridge. W rozmowie pojawił się temat, że dziadek niemieckiego rapera Ski Aggu pracował nad narzędziem Wahl-O-Mat (niemieckim internetowym doradcą wyborczym). Pojawił się pomysł, by zbudować nowy Wahl-O-Mat, który z pomocą AI pozwoli umiejscowić własne poglądy na tle tematów kampanii wyborczej. Ale czy nie byłoby jeszcze ciekawiej odwrócić sytuację i porozmawiać szerzej z partiami, które są dla nas istotne? I nie tylko poznać ich zdanie na temat z góry ustalonych tez, ale móc wyjaśnić zupełnie indywidualne kwestie? I tak pod koniec listopada 2024 roku narodził się pomysł na wahl.chat.',
        outro: 'Więcej informacji znajdziesz pod adresem /about-us.',
      },
    },
    {
      id: 'wahl-o-mat-difference',
      title: 'Czym wahl.chat różni się od Wahl-O-Mat?',
      content: {
        intro:
          'W Wahl-O-Mat odpowiada się na z góry ustalone tezy „zgadzam się”, „neutralnie” albo „nie zgadzam się”. wahl.chat jest natomiast jak otwarta rozmowa, która pomaga lepiej zrozumieć, czego domagają się partie.',
        orderedList: [
          'Zadawać pytania na tematy, które interesują cię najbardziej.',
          'Wchodzić w szczegóły, aby dokładnie zrozumieć pojęcia, wizje i plany partii.',
          'Krytycznie oceniać stanowiska, aby rozważyć argumenty za i przeciw.',
        ],
      },
    },
    {
      id: 'data-privacy',
      title: 'Czy moje dane są bezpieczne podczas korzystania z wahl.chat?',
      content: {
        paragraphs: [
          'Tak, wahl.chat działa bez plików cookie i bez gromadzenia danych osobowych. Zapisywane są jedynie czaty, w formie zanonimizowanej. Dzięki kontroli dostępu zapobiegamy nieuprawnionemu dostępowi do czatów innych osób.',
          'Mimo to warto unikać wpisywania do czatów wrażliwych danych osobowych.',
        ],
      },
    },
    {
      id: 'usage-statistics',
      title: 'Czy zbierane są statystyki użytkowania?',
      content: {
        paragraphs: [
          'Aby stale ulepszać wahl.chat, zapytania do strony i zanonimizowane historie czatów są wykorzystywane do wyznaczania zbiorczych statystyk, takich jak liczba pytań, na które udzielono odpowiedzi, czy partie, z którymi najczęściej się czatuje.',
          'Ponieważ rozwojowi wahl.chat towarzyszą badania naukowe, od czasu do czasu będziemy dawać naszym użytkowniczkom i użytkownikom możliwość wzięcia udziału w badaniach. Udział będzie w 100% dobrowolny, a odmowa nie wpłynie na dalszą możliwość korzystania z wahl.chat. W tych badaniach będziemy wykorzystywać zanonimizowane statystyki użytkowania, aby analizować wpływ wahl.chat i dalej zwiększać jego pozytywne oddziaływanie.',
        ],
      },
    },
    {
      id: 'learning',
      title: 'Czy wahl.chat z czasem samodzielnie się uczy?',
      content: {
        paragraphs: [
          'Nie, historie czatów nie są wykorzystywane do dalszego trenowania modeli LLM. Stale pracujemy jednak nad poprawą jakości odpowiedzi, na bieżąco aktualizujemy naszą bazę danych i planujemy dodawać kolejne istotne dokumenty do generowania odpowiedzi.',
        ],
      },
    },
    {
      id: 'contribute',
      title: 'Jak mogę przyczynić się do rozwoju wahl.chat?',
      content: {
        paragraphs: [
          'wahl.chat to projekt open source, a nasz kod jest publicznie dostępny na GitHubie pod adresem https://github.com/wahl-chat.',
          'Cieszymy się z każdego wsparcia i zawsze szukamy wolontariuszek i wolontariuszy, którzy chcą razem z nami wzmacniać demokrację. Jeśli chcesz się zaangażować, napisz do nas na info@wahl.chat.',
        ],
      },
    },
  ],
};
