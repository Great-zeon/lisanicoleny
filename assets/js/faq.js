/**
 * Accessible FAQ Accordion with keyboard navigation & aria-expanded state.
 */
var Accordion = function (el, multiple) {
  this.el = el || {};
  this.multiple = multiple || false;

  var links = this.el.find('.wionfaq-header');
  links.each(function () {
    var $btn = $(this);
    var isOpen = $btn.parent().hasClass('open');
    $btn.attr('aria-expanded', isOpen ? 'true' : 'false');
    if ($btn.prop('tagName') !== 'BUTTON') {
      $btn.attr({ role: 'button', tabindex: '0' });
    }
  });

  links.on('click', {
    el: this.el,
    multiple: this.multiple
  }, this.dropdown);

  links.on('keydown', {
    el: this.el,
    multiple: this.multiple
  }, function (e) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      $(this).trigger('click');
    }
  });
};

Accordion.prototype.dropdown = function (e) {
  var $el = e.data.el;
  var $this = $(this);
  var $next = $this.next();

  $next.slideToggle(200);
  $this.parent().toggleClass('open');
  $this.attr('aria-expanded', $this.parent().hasClass('open') ? 'true' : 'false');

  if (!e.data.multiple) {
    var $others = $el.find('.wionfaq-body').not($next);
    $others.slideUp(200).parent().removeClass('open');
    $others.prev('.wionfaq-header').attr('aria-expanded', 'false');
  }
};

var accordion = new Accordion($('.wionfaq-wrap1'), false);
