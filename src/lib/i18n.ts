import type { Lang } from "./types";

export interface SiteStrings {
  brandName: string;
  nav: {
    ariaLabel: string;
    home: string;
    write: string;
    mailbox: string;
    about: string;
    language: string;
    volume: string;
    sleigh: string;
  };
  audio: {
    volumeAria: string;
    mute: string;
    unmute: string;
  };
  langLabel: string;
  hero: {
    title: string;
    subtitle: string;
    scrollInvite: string;
    cta: string;
  };
  chest: {
    title: string;
    subtitle: string;
    openAction: string;
    opening: string;
  };
  form: {
    nameLabel: string;
    namePlaceholder: string;
    cityLabel: string;
    cityPlaceholder: string;
    useLocation: string;
    locating: string;
    ideasPrompt: string;
    ideas: { label: string; text: string }[];
    letterPlaceholder: string;
    shareLabel: string;
    shareHint: string;
    shareYes: string;
    shareNo: string;
    saveCopyBefore: string;
    sendToSanta: string;
    sending: string;
    errorMissing: string;
    errorInvalidNameCity: string;
    errorTooLong: string;
    errorGeoUnsupported: string;
    errorGeoDenied: string;
    errorSend: string;
  };
  readingModal: {
    receivingStatus: string;
    readingStatus: string;
    placingReadStatus: string;
    thinkingStatus: string;
    slowConnectionWarning: string;
    fetchingBlankStatus: string;
    writingStatus: string;
    skipTyping: string;
    listenReply: string;
    loadingVoice: string;
    stopReading: string;
    ttsError: string;
    saveSantaReply: string;
    saveAsImage: string;
    saveWithVoice: string;
    viewMailbox: string;
    writeAgain: string;
    fromLabel: string;
    originLabel: string;
    toLabel: string;
    destLabel: string;
  };
  mailbox: {
    title: string;
    readFull: string;
    spiritLabel: string;
    empty: string;
    modalYourLetter: string;
    modalSantaReply: string;
    close: string;
  };
  finale: {
    title: string;
    videoAria: string;
  };
  about: {
    title: string;
    storyTitle: string;
    storyBody: string;
    privacyTitle: string;
    privacyBody: string;
  };
  reminder: {
    question: string;
    saveMyLetter: string;
    saveSantaReply: string;
    chooseTitle: string;
    asImage: string;
    withSantaVoice: string;
    generatingVoiceTitle: string;
    generatingVoiceHint: string;
    cancel: string;
    sendByEmail: string;
    emailPlaceholder: string;
    emailSend: string;
    emailSending: string;
    emailSent: string;
    emailPrivacyNote: string;
  };
  footer: {
    copyright: string;
    socialAria: string;
    socialTitle: string;
  };
}

export const SITE_STRINGS: Record<Lang, SiteStrings> = {
  es: {
    brandName: "Servicio postal del Polo Norte",
    nav: {
      ariaLabel: "Secciones de la página",
      home: "Inicio",
      write: "Escribir",
      mailbox: "Buzón",
      about: "Acerca de",
      language: "Idioma",
      volume: "Volumen",
      sleigh: "Santa ya viene",
    },
    audio: {
      volumeAria: "Volumen general",
      mute: "Silenciar sonido",
      unmute: "Activar sonido",
    },
    langLabel: "Selector de idioma",
    hero: {
      title: "La correspondencia\nde Santa",
      subtitle:
        "Disfruta escribir tu carta y recibir la respuesta de Santa, acompañado de música navideña.",
      scrollInvite: "Desliza",
      cta: "Escribir carta",
    },
    chest: {
      title: "Cofre de correspondencia",
      subtitle:
        "Toca el cofre o espera a que la varita del hada libere el pergamino para tu carta.",
      openAction: "Abrir pergamino",
      opening: "El hada está abriendo el cofre...",
    },
    form: {
      nameLabel: "¿Cómo te gusta que te llamen?",
      namePlaceholder: "Pon tu nombre o apodo",
      cityLabel: "Tu lugar:",
      cityPlaceholder: "Pon tu ciudad o país",
      useLocation: "Usar mi ubicación",
      locating: "Ubicando...",
      ideasPrompt: "Si quieres ideas para escribir\nselecciona una idea",
      ideas: [
        {
          label: "Salud y familia",
          text: "Querido Santa, este año agradezco mucho por mi familia. Deseo que tengamos salud, calma y momentos juntos en casa.",
        },
        {
          label: "Metas y estudio",
          text: "Hola Santa, trabajé con constancia en mis estudios y proyectos. Me gustaría seguir aprendiendo y compartir lo logrado.",
        },
        {
          label: "Un regalo especial",
          text: "Querido Santa, ojalá puedas pasar por nuestra casa esta Nochebuena. Me haría mucha ilusión recibir un libro o un juego de mesa.",
        },
        {
          label: "Gratitud y paz",
          text: "Hola Santa, te escribo para desearte un buen viaje con Rodolfo y los elfos. Gracias por mantener viva la ilusión.",
        },
      ],
      letterPlaceholder: "Escribe aquí tu carta para Santa...",
      shareLabel: "¿Deseas compartir tu carta en el buzón?",
      shareHint: "Si eliges No, tu carta se enviará a Santa pero no aparecerá en el buzón.",
      shareYes: "Sí",
      shareNo: "No",
      saveCopyBefore: "Guardar copia",
      sendToSanta: "Enviar a Santa",
      sending: "Enviando...",
      errorMissing: "Completa tu nombre, tu ciudad y tu carta antes de enviarla.",
      errorInvalidNameCity: "Escribe un nombre y una ciudad válidos (sin números ni símbolos).",
      errorTooLong: "Tu carta no puede superar los 300 caracteres.",
      errorGeoUnsupported: "Tu navegador no permite obtener la ubicación.",
      errorGeoDenied: "No se otorgó permiso para leer tu ubicación. Escribe tu ciudad manualmente.",
      errorSend: "No fue posible enviar tu carta en este momento.",
    },
    readingModal: {
      receivingStatus: "El hada dejó tu carta sobre el escritorio...",
      readingStatus: "Santa está leyendo tu carta...",
      placingReadStatus: "Santa coloca tu carta junto a la vela...",
      thinkingStatus: "Santa está pensando su respuesta...",
      slowConnectionWarning: "Hay tormenta de nieve en la línea. Revisa tu conexión.",
      fetchingBlankStatus: "Santa toma una hoja en blanco...",
      writingStatus: "Santa está escribiendo su respuesta...",
      skipTyping: "Mostrar completa",
      listenReply: "Escuchar carta",
      loadingVoice: "Preparando voz...",
      stopReading: "Detener lectura",
      ttsError: "No se pudo reproducir la lectura en local.",
      saveSantaReply: "Guardar la respuesta de Santa",
      saveAsImage: "Guardar carta como imagen",
      saveWithVoice: "Guardar con voz de Santa",
      viewMailbox: "Ver el buzón",
      writeAgain: "Volver a escribir",
      fromLabel: "De: Santa Claus",
      originLabel: "Desde: Polo Norte",
      toLabel: "Para:",
      destLabel: "Hacia:",
    },
    mailbox: {
      title: "Cartas recientes en el buzón de Santa",
      readFull: "Leer completa",
      spiritLabel: "Espíritu navideño",
      empty: "Aún no hay cartas registradas en esta sesión.",
      modalYourLetter: "Carta enviada",
      modalSantaReply: "Respuesta de Santa",
      close: "Cerrar",
    },
    finale: {
      title: "Santa ya viene",
      videoAria: "Escena animada con Santa, la Señora Claus, un duende y sus renos volando sobre los pinos",
    },
    about: {
      title: "Acerca de",
      storyTitle: "El correo del Polo Norte y CyberPenguin",
      storyBody:
        "Esta Navidad, CyberPenguin colaboró con Santa para abrir su oficina postal en internet y acercar el Polo Norte a cualquier ciudad. Así puedes escribir tu carta, recibir la respuesta en vivo, compartir tus buenos deseos en el buzón, guardar tu recuerdo y recibir la carta por correo electrónico.",
      privacyTitle: "Cuidado de tu correspondencia",
      privacyBody:
        "En el taller cuidamos tus datos con el mismo esmero que cada carta. Si eliges recibir tu postal y la respuesta por correo electrónico, tu dirección se utiliza únicamente en ese momento para enviártelas y no se guarda en ningún registro. En el buzón público se muestran el nombre o apodo, la ciudad y el mensaje que decidas compartir.",
    },
    reminder: {
      question: "¿Olvidaste guardar una copia de lo que escribiste a Santa y lo que te contestó?",
      saveMyLetter: "Guardar mi carta",
      saveSantaReply: "Guardar la respuesta de Santa",
      chooseTitle: "Elige cómo quieres conservar tu carta",
      asImage: "Como imagen",
      withSantaVoice: "Con voz de Santa",
      generatingVoiceTitle: "Grabando la voz de Santa...",
      generatingVoiceHint: "Santa está leyendo la carta en el estudio del Polo Norte.",
      cancel: "Cancelar",
      sendByEmail: "Recibir por email",
      emailPlaceholder: "tu@correo.com",
      emailSend: "Enviar",
      emailSending: "Enviando...",
      emailSent: "Listo, ya los hemos enviado.",
      emailPrivacyNote: "Este correo solo se usará para el envío y no se almacenará.",
    },
    footer: {
      copyright: "Servicio postal del Polo Norte by CyberPenguin",
      socialAria: "Redes sociales",
      socialTitle: "Redes sociales",
    },
  },
  en: {
    brandName: "North Pole Postal Service",
    nav: {
      ariaLabel: "Page sections",
      home: "Home",
      write: "Write",
      mailbox: "Mailbox",
      about: "About",
      language: "Language",
      volume: "Volume",
      sleigh: "Santa is coming",
    },
    audio: {
      volumeAria: "Master volume",
      mute: "Mute sound",
      unmute: "Unmute sound",
    },
    langLabel: "Language selector",
    hero: {
      title: "Santa's\nCorrespondence",
      subtitle:
        "Enjoy writing your letter and receiving Santa's reply, accompanied by holiday music.",
      scrollInvite: "Scroll",
      cta: "Write letter",
    },
    chest: {
      title: "Correspondence chest",
      subtitle:
        "Tap the chest or let the fairy's wand release the parchment scroll for your letter.",
      openAction: "Open parchment",
      opening: "The fairy is opening the chest...",
    },
    form: {
      nameLabel: "What do you like to be called?",
      namePlaceholder: "Your name or nickname",
      cityLabel: "Your place:",
      cityPlaceholder: "Your city or country",
      useLocation: "Use my location",
      locating: "Locating...",
      ideasPrompt: "If you want ideas to write\nchoose one below",
      ideas: [
        {
          label: "Family and health",
          text: "Dear Santa, I am grateful for my family this year. I wish for good health, peaceful evenings, and joyful moments together.",
        },
        {
          label: "Goals and learning",
          text: "Hello Santa, I worked steadily on my studies and projects this year. I hope to keep learning and sharing good news.",
        },
        {
          label: "A special wish",
          text: "Dear Santa, I hope you can stop by our home on Christmas Eve. A good book or a board game would make me very happy.",
        },
        {
          label: "Gratitude and peace",
          text: "Hello Santa, I am writing to wish you, Rudolph, and the elves a safe flight. Thank you for keeping the season bright.",
        },
      ],
      letterPlaceholder: "Write your letter to Santa here...",
      shareLabel: "Do you want to share your letter?",
      shareHint: "If you choose No, your letter will still be sent to Santa, without appearing in the mailbox.",
      shareYes: "Yes",
      shareNo: "No",
      saveCopyBefore: "Save copy",
      sendToSanta: "Send to Santa",
      sending: "Sending...",
      errorMissing: "Please complete your name, city, and letter before sending.",
      errorInvalidNameCity: "Please enter a valid name and city (without numbers or symbols).",
      errorTooLong: "Your letter cannot exceed 300 characters.",
      errorGeoUnsupported: "Your browser does not support geolocation.",
      errorGeoDenied: "Location permission was denied. Please write your city manually.",
      errorSend: "Unable to send your letter right now.",
    },
    readingModal: {
      receivingStatus: "The fairy placed your letter on the desk...",
      readingStatus: "Santa is reading your letter...",
      placingReadStatus: "Santa places your letter beside the candle...",
      thinkingStatus: "Santa is thinking of his reply...",
      slowConnectionWarning: "Your connection may be unstable; please check your internet connection.",
      fetchingBlankStatus: "Santa picks up a fresh sheet...",
      writingStatus: "Santa is writing his reply...",
      skipTyping: "Show full letter",
      listenReply: "Listen to letter",
      loadingVoice: "Preparing voice...",
      stopReading: "Stop reading",
      ttsError: "Could not play local voice reading.",
      saveSantaReply: "Save Santa's reply",
      saveAsImage: "Save letter as image",
      saveWithVoice: "Save with Santa's voice",
      viewMailbox: "View mailbox",
      writeAgain: "Write another letter",
      fromLabel: "From: Santa Claus",
      originLabel: "Origin: North Pole",
      toLabel: "To:",
      destLabel: "Destination:",
    },
    mailbox: {
      title: "Recent letters\nin Santa's mailbox",
      readFull: "Read full letter",
      spiritLabel: "Holiday spirit",
      empty: "No letters have been recorded in this session yet.",
      modalYourLetter: "Sent letter",
      modalSantaReply: "Santa's reply",
      close: "Close",
    },
    finale: {
      title: "Santa is coming",
      videoAria: "Animated scene with Santa, Mrs. Claus, an elf, and reindeer flying over pine trees",
    },
    about: {
      title: "About",
      storyTitle: "The North Pole Post & CyberPenguin",
      storyBody:
        "This Christmas, CyberPenguin teamed up with Santa to bring the North Pole post office online and bring the North Pole closer to any city. That way you can write your letter, receive the reply live, share your holiday wishes in the mailbox, save your keepsake, and receive the letter by email.",
      privacyTitle: "Care for your correspondence",
      privacyBody:
        "At the workshop we look after your details with the same care as every letter. If you choose to receive your postcard and Santa's reply by email, your address is used only at that moment to deliver them and is never saved anywhere. The name or nickname, city, and message you choose to share are shown in the public mailbox.",
    },
    reminder: {
      question: "Did you forget to save a copy of what you wrote to Santa and what he replied?",
      saveMyLetter: "Save my letter",
      saveSantaReply: "Save Santa's reply",
      chooseTitle: "Choose how to keep your letter",
      asImage: "As an image",
      withSantaVoice: "With Santa's voice",
      generatingVoiceTitle: "Recording Santa's voice...",
      generatingVoiceHint: "Santa is reading the letter in the North Pole studio.",
      cancel: "Cancel",
      sendByEmail: "Receive by email",
      emailPlaceholder: "you@example.com",
      emailSend: "Send",
      emailSending: "Sending...",
      emailSent: "Done! We sent your letter and Santa's reply to your email.",
      emailPrivacyNote: "This email will not be stored; it is only used to send this message and then deleted.",
    },
    footer: {
      copyright: "North Pole Postal Service by CyberPenguin",
      socialAria: "Social links",
      socialTitle: "Social media",
    },
  },
};
