"use strict";

function _typeof(o) { "@babel/helpers - typeof"; return _typeof = "function" == typeof Symbol && "symbol" == typeof Symbol.iterator ? function (o) { return typeof o; } : function (o) { return o && "function" == typeof Symbol && o.constructor === Symbol && o !== Symbol.prototype ? "symbol" : typeof o; }, _typeof(o); }
function _defineProperty(e, r, t) { return (r = _toPropertyKey(r)) in e ? Object.defineProperty(e, r, { value: t, enumerable: !0, configurable: !0, writable: !0 }) : e[r] = t, e; }
function _toPropertyKey(t) { var i = _toPrimitive(t, "string"); return "symbol" == _typeof(i) ? i : i + ""; }
function _toPrimitive(t, r) { if ("object" != _typeof(t) || !t) return t; var e = t[Symbol.toPrimitive]; if (void 0 !== e) { var i = e.call(t, r || "default"); if ("object" != _typeof(i)) return i; throw new TypeError("@@toPrimitive must return a primitive value."); } return ("string" === r ? String : Number)(t); }
(function ($) {
  "use strict";

  /*--------------------------------------------------------------
  [Table of contents]
  WION HEADER TRIGER JS INIT
  WION HEADER STICKY MENU JS INIT
  WION PRELOADER JS INIT
  WION PROGRES CIRCLE JS INIT
  WION CTA SLIDER JS INIT
  WION CTA SLIDER JS INIT2
  WION TESTIMONIAL JS INIT
  WION HOVER REVEAL START JS INIT
  WION AOS ANIMATION JS INIT
  WION BRAND JS INIT
  WION BRAND JS INIT2
  WION TAB SLIDER JS INIT
  WION PORTFOLIO JS INIT
  WION MENU SIDEBAR JS INIT
  WION IMAGE EXPAND JS INIT
  WION TESTIMONA JS INIT2
  WION MAP JS INIT
  END IMAGE SCROLL ROTATE JS INIT
  WION GSAP IMAGE ANIMATION JS INIT

  /*--------------------------------------------------------------
  CUSTOM PRE DEFINE FUNCTION
  ------------------------------------------------------------*/
  /* is_exist() */
  if (!$) return;
  jQuery.fn.is_exist = function () {
    return this.length;
  };
  /*--------------------------------------------------------------
  WION HEADER TRIGER JS INIT
  --------------------------------------------------------------*/
  $(".wionheader-triger").on("click", function (e) {
    $(".wionsidemenu-column, .offcanvas-overlay").addClass("active");
    if (e && typeof e.preventDefault === "function") e.preventDefault();
  });
  $(".wionsidemenu-close, .offcanvas-overlay").on("click", function () {
    $(".wionsidemenu-column, .offcanvas-overlay").removeClass("active");
  });

  /*--------------------------------------------------------------
  WION STICKY MENU JS INIT
  --------------------------------------------------------------*/

  var lastScroll = 0;
  function sticky_header() {
    var header_hegith = $("header").innerHeight();
    var scroll = $(window).scrollTop();
    if (scroll > header_hegith && scroll > lastScroll) {
      $("header").addClass("hide-header");
    } else if (scroll < lastScroll) {
      $("header").removeClass("hide-header");
    }
    lastScroll = scroll;
  }
  $(function () {
    sticky_header();
  });
  window.onload = function () {
    sticky_header();
  };
  window.onscroll = function () {
    sticky_header();
  };
  window.onresize = function (event) {
    sticky_header();
  };
  $(window).on("scroll", function () {
    if ($(window).scrollTop() > 20) {
      $("#sticky-menu").addClass("sticky-menu");
    } else {
      $("#sticky-menu").removeClass("sticky-menu");
    }
  });

  /*--------------------------------------------------------------
  WION PROGRES CIRCLE JS INIT
  --------------------------------------------------------------*/

  var progressPath = document.querySelector(".progress-wrap path");
  if (progressPath) {
    var pathLength = progressPath.getTotalLength();
    progressPath.style.transition = progressPath.style.WebkitTransition = "none";
    progressPath.style.strokeDasharray = pathLength + " " + pathLength;
    progressPath.style.strokeDashoffset = pathLength;
    progressPath.getBoundingClientRect();
    progressPath.style.transition = progressPath.style.WebkitTransition = "stroke-dashoffset 10ms linear";
    var updateProgress = function updateProgress() {
      var scroll = $(window).scrollTop();
      var height = $(document).height() - $(window).height();
      var progress = height > 0 ? (pathLength - scroll * pathLength / height) : pathLength;
      progressPath.style.strokeDashoffset = progress;
    };
    updateProgress();
    $(window).scroll(updateProgress);
  }
  var offset = 50;
  var duration = 550;
  jQuery(window).on("scroll", function () {
    if (jQuery(this).scrollTop() > offset) {
      jQuery(".progress-wrap").addClass("active-progress");
    } else {
      jQuery(".progress-wrap").removeClass("active-progress");
    }
  });
  jQuery(".progress-wrap").on("click", function (event) {
    event.preventDefault();
    var prefersReduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    jQuery("html, body").animate({
      scrollTop: 0
    }, prefersReduced ? 0 : duration);
    return false;
  });
  /*--------------------------------------------------------------
  WION CTA SLIDER JS INIT
  --------------------------------------------------------------*/
  var t_slider = $(".wioncta-slider-init");
  if ($.fn.slick && t_slider.is_exist()) {
    t_slider.slick({
      slidesToShow: 1,
      slidesToScroll: 1,
      autoplay: true,
      autoplaySpeed: 0,
      speed: 13000,
      arrows: false,
      pauseOnHover: false,
      cssEase: "linear",
      responsive: [{
        breakpoint: 1024,
        settings: {
          speed: 8000 // override speed at this breakpoint
        }
      }, {
        breakpoint: 600,
        settings: {
          speed: 5000 // another override
        }
      }]
    });
  }
  /*--------------------------------------------------------------
  WION CTA SLIDER JS INIT2
  --------------------------------------------------------------*/
  var t_slider2 = $(".wioncta-slider-init2");
  if ($.fn.slick && t_slider2.is_exist()) {
    t_slider2.slick({
      slidesToShow: 1,
      slidesToScroll: 1,
      autoplay: true,
      autoplaySpeed: 0,
      speed: 13000,
      rtl: true,
      arrows: false,
      pauseOnHover: false,
      cssEase: "linear",
      responsive: [{
        breakpoint: 1024,
        settings: {
          speed: 8000 // override speed at this breakpoint
        }
      }, {
        breakpoint: 600,
        settings: {
          speed: 5000 // another override
        }
      }]
    });
  }

  /*--------------------------------------------------------------
  WION TESTIMONIAL JS INIT
  --------------------------------------------------------------*/
  var $carousel = $.fn.slick && $(".slick-slide-active").length && $(".slick-slide-active").slick({
    slidesToShow: 3,
    slidesToScroll: 1,
    dots: false,
    infinite: false,
    prevArrow: $(".slick-prev"),
    nextArrow: $(".slick-next"),
    responsive: [{
      breakpoint: 1199,
      settings: {
        slidesToShow: 2
      }
    }, {
      breakpoint: 767,
      settings: {
        slidesToShow: 1
      }
    }]
  });

  // WION HOVER REVEAL START JS INIT (rAF-throttled, desktop hover pointers only)
  var hoverItem = document.querySelectorAll(".wionhover-reveal-item");
  var canHover = !window.matchMedia || window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  function moveImage(e, itemEl, index) {
    var item = itemEl.getBoundingClientRect();
    var x = e.clientX - item.x;
    var y = e.clientY - item.y;
    if (itemEl.children[index]) {
      itemEl.children[index].style.transform = "translate(".concat(x, "px, ").concat(y, "px)");
    }
  }
  if (canHover) {
    hoverItem.forEach(function (item) {
      var rafId = null;
      item.addEventListener("mousemove", function (e) {
        if (rafId !== null) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(function () {
          moveImage(e, item, 1);
          rafId = null;
        });
      });
    });
  }

  /*--------------------------------------------------------------
  WION AOS ANIMATION JS INIT
  --------------------------------------------------------------*/
  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.documentElement.classList.toggle("no-scroll-motion", reduceMotion || !window.AOS);
  if (window.AOS) AOS.init({
    once: true,
    duration: reduceMotion ? 0 : 600,
    disable: reduceMotion
  });

  /*--------------------------------------------------------------
  WION tp-text-invert-3
  --------------------------------------------------------------*/

  function WION_text_invert() {
    var split_1 = new SplitText(".WION_text_invert", {
      type: "lines"
    });
    split_1.lines.forEach(function (target) {
      gsap.to(target, {
        backgroundPositionX: 0,
        ease: "none",
        scrollTrigger: {
          trigger: target,
          scrub: 1,
          start: "top 85%",
          end: "bottom center"
        }
      });
    });
  }
  function WION_text_invert_2() {
    var split_2 = new SplitText(".WION_text_invert_2", {
      type: "lines"
    });
    split_2.lines.forEach(function (target) {
      gsap.to(target, {
        backgroundPositionX: 0,
        ease: "none",
        scrollTrigger: {
          trigger: target,
          scrub: 1,
          start: "top 85%",
          end: "bottom center"
        }
      });
    });
  }
  $(function () {
    if (!reduceMotion && window.SplitText && window.gsap) WION_text_invert();
    if (!reduceMotion && window.SplitText && window.gsap) WION_text_invert_2();
  });

  /*--------------------------------------------------------------
  WION BRAND JS INIT
  --------------------------------------------------------------*/

  var i_slider_data = $(".wionbrand-slider-js-init");
  if ($.fn.slick && i_slider_data.is_exist()) {
    i_slider_data.slick({
      slidesToShow: 3,
      slidesToScroll: 1,
      autoplay: true,
      autoplaySpeed: 0,
      speed: 3000,
      arrows: false,
      pauseOnHover: false,
      cssEase: "linear",
      responsive: [{
        breakpoint: 500,
        settings: {
          slidesToShow: 2
        }
      }]
    });
  }

  /*--------------------------------------------------------------
  WION BRAND JS INIT2
  --------------------------------------------------------------*/
  var i_slider_data = $(".wionbrand-slider-js-init2");
  if ($.fn.slick && i_slider_data.is_exist()) {
    i_slider_data.slick({
      slidesToShow: 3,
      slidesToScroll: 1,
      autoplay: true,
      autoplaySpeed: 0,
      speed: 3000,
      arrows: false,
      rtl: true,
      pauseOnHover: false,
      cssEase: "linear",
      responsive: [{
        breakpoint: 500,
        settings: {
          slidesToShow: 2
        }
      }]
    });
  }

  /*--------------------------------------------------------------
  WION TAB SLIDER JS INIT
  --------------------------------------------------------------*/
  $("ul.tabs li").click(function () {
    var tab_id = $(this).attr("data-tab");
    $("ul.tabs li").removeClass("current");
    $(".wiontab-content").removeClass("current");
    $(this).addClass("current");
    $("#" + tab_id).addClass("current");
  });

  /*--------------------------------------------------------------
  WION PORTFOLIO JS INIT
  --------------------------------------------------------------*/

  var i_slider_data = $(".wionportfolio-slider-js-init");
  if ($.fn.slick && i_slider_data.is_exist()) {
    i_slider_data.slick({
      slidesToShow: 3,
      slidesToScroll: 1,
      autoplay: true,
      autoplaySpeed: 2500,
      speed: 800,
      infinite: true,
      arrows: false,
      pauseOnHover: true,
      responsive: [
        {
          breakpoint: 991,
          settings: {
            slidesToShow: 2,
            slidesToScroll: 1
          }
        },
        {
          breakpoint: 600,
          settings: {
            slidesToShow: 1,
            slidesToScroll: 1
          }
        }
      ]
    });
  }

  /*--------------------------------------------------------------
  WION MENU SIDEBAR JS INIT
  --------------------------------------------------------------*/
  $(".wionheader-barger").on("click", function (e) {
    $(".wionsidemenu-column2, .offcanvas-overlay").addClass("active");
    event.preventDefault(e);
  });
  $(".wionsidemenu-close, .offcanvas-overlay").on("click", function () {
    $(".wionsidemenu-column2, .offcanvas-overlay").removeClass("active");
  });

  /*--------------------------------------------------------------
  WION IMAGE EXPAND JS INIT
  --------------------------------------------------------------*/

  var items = document.querySelectorAll(".wionp-img-expand-wrap");
  if (items.length) {
    items.forEach(function (item) {
      item.addEventListener("mouseover", function () {
        // Remove 'hovered' class from all items
        items.forEach(function (otheritem) {
          otheritem.classList.remove("expand");
        });

        // Add 'hovered' class to the current item
        item.classList.add("expand");
      });
    });
  }
  $(window).on("resize", function () { }); // end window resize

  /*===========================================
      =    On Load Function      =
  =============================================*/
  $(window).on("load", function () {
    preloader();
    if ($.fn.mCustomScrollbar) $(".mcs-horizontal").mCustomScrollbar({
      axis: "x",
      theme: "dark-thick",
      autoExpandScrollbar: true,
      advanced: {
        autoExpandHorizontalScroll: true
      },
      updateOnContentResize: true,
      scrollbarPosition: "outside",
      scrollInertia: 200
    });
  });

  /*--------------------------------------------------------------
  WION TESTIMONA JS INIT2
  --------------------------------------------------------------*/

  var t_slider = $(".wiont-slider-init2");
  if ($.fn.slick && t_slider.is_exist()) {
    t_slider.slick(_defineProperty(_defineProperty(_defineProperty({
      slidesToShow: 1,
      slidesToScroll: 1,
      autoplay: false,
      arrows: false,
      dots: true,
      infinite: true
    }, "autoplay", true), "speed", 1000), "lazyLoad", "progressive"));
  }

  /*--------------------------------------------------------------
  WION MAP JS INIT
  ------------------------------------------------------------*/
  var google_map = $("#map");
  if (google_map.is_exist() && window.google?.maps) {
    var init = function init() {
      var mapOptions = {
        zoom: 11,
        scrollwheel: false,
        navigationControl: false,
        mapTypeControl: false,
        scaleControl: false,
        draggable: true,
        disableDefaultUI: true,
        center: new google.maps.LatLng(40.67, -73.94),
        styles: [{
          featureType: "landscape.man_made",
          elementType: "geometry",
          stylers: [{
            color: "#f7f1df"
          }]
        }, {
          featureType: "landscape.natural",
          elementType: "geometry",
          stylers: [{
            color: "#d0e3b4"
          }]
        }, {
          featureType: "landscape.natural.terrain",
          elementType: "geometry",
          stylers: [{
            visibility: "off"
          }]
        }, {
          featureType: "poi",
          elementType: "labels",
          stylers: [{
            visibility: "off"
          }]
        }, {
          featureType: "poi.business",
          elementType: "all",
          stylers: [{
            visibility: "off"
          }]
        }, {
          featureType: "poi.medical",
          elementType: "geometry",
          stylers: [{
            color: "#fbd3da"
          }]
        }, {
          featureType: "poi.park",
          elementType: "geometry",
          stylers: [{
            color: "#bde6ab"
          }]
        }, {
          featureType: "road",
          elementType: "geometry.stroke",
          stylers: [{
            visibility: "off"
          }]
        }, {
          featureType: "road",
          elementType: "labels",
          stylers: [{
            visibility: "off"
          }]
        }, {
          featureType: "road.highway",
          elementType: "geometry.fill",
          stylers: [{
            color: "#ffe15f"
          }]
        }, {
          featureType: "road.highway",
          elementType: "geometry.stroke",
          stylers: [{
            color: "#efd151"
          }]
        }, {
          featureType: "road.arterial",
          elementType: "geometry.fill",
          stylers: [{
            color: "#ffffff"
          }]
        }, {
          featureType: "road.local",
          elementType: "geometry.fill",
          stylers: [{
            color: "black"
          }]
        }, {
          featureType: "transit.station.airport",
          elementType: "geometry.fill",
          stylers: [{
            color: "#cfb2db"
          }]
        }, {
          featureType: "water",
          elementType: "geometry",
          stylers: [{
            color: "#a2daf2"
          }]
        }]
      };
      var mapElement = document.getElementById("map");
      var map = new google.maps.Map(mapElement, mapOptions);
      var marker = new google.maps.Marker({
        position: new google.maps.LatLng(40.6729, -73.5098),
        map: map,
        title: "Lisa Nicole NY Studio"
      });
      var contentString = '<div id="content"><div id="tpw"><h3>Lisa Nicole NY Studio</h3><p>Wantagh, NY 11793</p></div></div>';
      var infowindow = new google.maps.InfoWindow({
        content: contentString,
        maxWidth: 280
      });
      marker.setAnimation(google.maps.Animation.BOUNCE);
      setTimeout(function () {
        marker.setAnimation(null);
      }, 750); //time it takes for one bounce

      google.maps.event.addListener(marker, "click", function () {
        infowindow.open(map, marker);
      });
    };
    google.maps.event.addDomListener(window, "load", init);
  }

  /*===========================================
    = WION IMAGE SCROLL ROTATE JS INIT      =
  =============================================*/

  if (window.Swiper && $(".wionabout-thumb-slider").length) new Swiper(".wionabout-thumb-slider", {
    effect: "coverflow",
    loop: true,
    speed: 2500,
    centeredSlides: true,
    slidesPerView: 3,
    initialSlide: 3,
    keyboardControl: true,
    mousewheelControl: false,
    lazyLoading: true,
    preventClicks: false,
    preventClicksPropagation: false,
    lazyLoadingInPrevNext: true,
    infinite: true,
    autoplay: {
      delay: 0
    },
    coverflow: {
      rotate: 0,
      stretch: 3,
      depth: 395,
      modifier: 1
    },
    breakpoints: {
      767: {
        slidesPerView: 1
      },
      991: {
        slidesPerView: 2.24
      }
    }
  });

  /*===========================================
    =    WION GSAP IMAGE ANIMATION JS INIT      =
  =============================================*/

  if (!reduceMotion && window.gsap && window.ScrollTrigger) {
    gsap.registerPlugin(ScrollTrigger);
    var tl = gsap.timeline({
      scrollTrigger: {
        trigger: ".wionabout-animation-wraper",
        start: "top top",
        end: "+=110%",
        scrub: 1.2,
        pin: true,
        anticipatePin: 1
      }
    });
    tl.to("#image-tl", {
      x: "-90vw",
      y: "-90vh",
      rotation: -15
    }, 0);
    tl.to("#image-tr", {
      x: "80vw",
      y: "-80vh",
      rotation: 15
    }, 0);
    tl.to("#image-bl", {
      x: "-75vw",
      y: "80vh",
      rotation: -15
    }, 0);
    tl.to("#image-br", {
      x: "75vw",
      y: "80vh",
      rotation: 15
    }, 0);
    tl.from(".text-content", {
      opacity: 0,
      scale: 0.8,
      duration: 0.6
    }, 0);

    /*===========================================
      =    WION IMAGE SCROLL ROTATE JS INIT      =
    =============================================*/

    gsap.registerPlugin(ScrollTrigger);
    gsap.to(".box", {
      rotation: -15,
      scrollTrigger: {
        trigger: ".animation-container",
        start: "top center",
        end: "bottom center",
        scrub: true // smooth scroll-link
      }
    });
    gsap.registerPlugin(ScrollTrigger);
    gsap.to(".box3", {
      rotation: 15,
      scrollTrigger: {
        trigger: ".animation-container",
        start: "top center",
        end: "left top",
        scrub: true // smooth scroll-link
      }
    });
    gsap.registerPlugin(ScrollTrigger);
    gsap.to(".box4", {
      rotation: -30,
      scrollTrigger: {
        trigger: ".animation-container",
        start: "top center",
        end: "left top",
        scrub: true // smooth scroll-link
      }
    });
    gsap.registerPlugin(ScrollTrigger);
    gsap.to(".box5", {
      rotation: 30,
      scrollTrigger: {
        trigger: ".animation-container",
        start: "top center",
        end: "left top",
        scrub: true // smooth scroll-link
      }
    });
    gsap.registerPlugin(ScrollTrigger);
    gsap.to(".box6", {
      rotation: -15,
      scrollTrigger: {
        trigger: ".animation-container",
        start: "top center",
        end: "left top",
        scrub: true // smooth scroll-link
      }
    });
    gsap.registerPlugin(ScrollTrigger);
    gsap.to(".box7", {
      rotation: 15,
      scrollTrigger: {
        trigger: ".animation-container",
        start: "top center",
        end: "left top",
        scrub: true // smooth scroll-link
      }
    });
  }

  /*===========================================
    =    Preloader      =
  =============================================*/
  function preloader() {
    if ($(".preloader").length) {
      $(".preloader").fadeOut(300, function () {
        $(this).hide();
      });
    }
  }

  // Safety fallback: ensure preloader is hidden within 400ms even if window.onload is delayed
  setTimeout(preloader, 400);
  $(document).ready(preloader);

  // 32. portfolio panel //
})(jQuery);

// add thumb anim

if (window.gsap && window.ScrollTrigger && document.querySelector(".wionhero-section3") &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
  gsap.registerPlugin(ScrollTrigger);
  gsap.timeline({
    scrollTrigger: {
      trigger: ".wionhero-section3",
      start: "top top",
      end: "+=2000",
      scrub: true,
      pin: ".wionhome-3-thumb-wrap"
    }
  }).fromTo(".left-rotate img", {
    y: -350
  }, {
    y: -2500
  }).fromTo(".right-rotate img", {
    y: -600
  }, {
    y: -3000
  }, 0 // start at same time as left image
  );
}

// Discreet Staff Dashboard Access:
// 1. Keyboard shortcut: Ctrl+Shift+A or Cmd+Shift+A from any page
window.addEventListener('keydown', function (e) {
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'A' || e.key === 'a')) {
    e.preventDefault();
    window.location.href = window.location.pathname.includes('/admin/') ? '../index.html' : 'admin/index.html';
  }
});

// 2. Triple-click on footer copyright text
document.addEventListener('DOMContentLoaded', function () {
  var footerTexts = document.querySelectorAll('.wionfooter-bottom-text p');
  footerTexts.forEach(function (el) {
    var clicks = 0;
    var timer = null;
    el.style.cursor = 'default';
    el.addEventListener('click', function (ev) {
      // Don't intercept if clicking an actual link directly
      if (ev.target && ev.target.tagName === 'A') return;
      clicks++;
      clearTimeout(timer);
      if (clicks >= 3) {
        clicks = 0;
        window.location.href = 'admin/index.html';
      } else {
        timer = setTimeout(function () { clicks = 0; }, 500);
      }
    });
  });
});
// Preserve the hosted booking path if a third-party badge fails to render.
document.addEventListener('DOMContentLoaded', function () {
  if (!document.querySelector('script[src="https://assets.calendly.com/assets/external/widget.js"]')) return;
  const inquiry = [...document.querySelectorAll('a[href]')].find(link =>
    /^book appointment$/i.test(link.textContent.trim()) && link.closest('footer'));
  if (!inquiry) return;
  const direct = document.createElement('a');
  direct.href = 'https://calendly.com/lisanicolenyllc/30min';
  direct.textContent = 'Schedule a 30-minute meeting';
  direct.className = 'direct-booking-link';
  const item = inquiry.closest('li');
  if (item) {
    const fallback = document.createElement('li');
    fallback.append(direct);
    item.after(fallback);
  } else {
    inquiry.after(direct);
  }
});
