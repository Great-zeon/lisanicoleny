/**
 * Lisa Makeup - EmailJS Contact Form Handler
 * 
 * Instructions:
 * 1. Sign up at https://www.emailjs.com/
 * 2. Add your Email Service (e.g. Gmail) -> get SERVICE ID
 * 3. Create an Email Template -> get TEMPLATE ID
 * 4. Go to Account -> Public Key -> get PUBLIC KEY
 * 5. Replace the placeholder values below with your credentials.
 */

(function () {
  'use strict';

  // ==========================================
  // CONFIGURATION: EmailJS Credentials Connected
  // ==========================================
  const EMAILJS_PUBLIC_KEY = "Oj8xg8e_A9lfIh9eK";
  const EMAILJS_PRIVATE_KEY = "AjdX23y3YEvOIn_IbbB3G";
  const EMAILJS_SERVICE_ID = "service_sipy0qi";
  const EMAILJS_TEMPLATE_ID = "template_atfyitd";

  // Inject CSS for the submit button spinner loader
  const style = document.createElement('style');
  style.textContent = `
    @keyframes emailjs-spin {
      0% { transform: rotate(0deg); }
      100% { transform: rotate(360deg); }
    }
    .emailjs-spinner {
      display: inline-block;
      width: 16px;
      height: 16px;
      margin-right: 8px;
      vertical-align: middle;
      border: 2px solid rgba(255, 255, 255, 0.4);
      border-radius: 50%;
      border-top-color: #ffffff;
      animation: emailjs-spin 0.8s linear infinite;
    }
    .wiondefault-btn:disabled {
      opacity: 0.7;
      cursor: not-allowed !important;
      pointer-events: none;
    }
  `;
  document.head.appendChild(style);

  // Initialize EmailJS once DOM is loaded
  document.addEventListener('DOMContentLoaded', function () {
    // Initialize EmailJS SDK if public key is configured
    if (typeof emailjs !== 'undefined' && EMAILJS_PUBLIC_KEY && EMAILJS_PUBLIC_KEY !== "YOUR_PUBLIC_KEY") {
      emailjs.init({ publicKey: EMAILJS_PUBLIC_KEY });
    }

    // Attach event listeners to all contact forms
    const forms = document.querySelectorAll('form[data-emailjs-form], .contact-form-emailjs');
    
    forms.forEach(function (form) {
      form.addEventListener('submit', handleFormSubmit);
    });
  });

  /**
   * Form Submit Handler
   */
  function handleFormSubmit(e) {
    e.preventDefault();
    const form = e.target;
    const submitBtn = form.querySelector('button[type="submit"], .submit-btn');

    // 1. Check if EmailJS credentials have been set
    if (
      !EMAILJS_PUBLIC_KEY || EMAILJS_PUBLIC_KEY === "YOUR_PUBLIC_KEY" ||
      !EMAILJS_SERVICE_ID || EMAILJS_SERVICE_ID === "YOUR_SERVICE_ID" ||
      !EMAILJS_TEMPLATE_ID || EMAILJS_TEMPLATE_ID === "YOUR_TEMPLATE_ID"
    ) {
      if (typeof Swal !== 'undefined') {
        Swal.fire({
          icon: 'warning',
          title: 'EmailJS Configuration Required',
          html: 'Please open <code>assets/js/contact-form.js</code> and enter your actual <b>PUBLIC_KEY</b>, <b>SERVICE_ID</b>, and <b>TEMPLATE_ID</b>.',
          confirmButtonColor: '#d4a373'
        });
      } else {
        alert('EmailJS Configuration Required: Please update your keys in assets/js/contact-form.js');
      }
      return;
    }

    // 2. Prepare Form Data
    const formData = new FormData(form);
    const firstName = (formData.get('first_name') || '').toString().trim();
    const lastName = (formData.get('last_name') || '').toString().trim();
    const email = (formData.get('user_email') || '').toString().trim();
    const phone = (formData.get('user_phone') || '').toString().trim();
    const subject = (formData.get('subject') || 'New Website Contact Inquiry').toString().trim();
    const message = (formData.get('message') || '').toString().trim();

    const templateParams = {
      first_name: firstName,
      last_name: lastName,
      from_name: `${firstName} ${lastName}`.trim() || 'Website Visitor',
      user_email: email,
      reply_to: email,
      user_phone: phone,
      subject: subject,
      message: message
    };

    // 3. UI State: Show Spinner Loader on Submit Button
    let originalBtnHtml = '';
    if (submitBtn) {
      originalBtnHtml = submitBtn.innerHTML;
      submitBtn.disabled = true;
      submitBtn.innerHTML = `<span class="emailjs-spinner"></span> Sending...`;
    }

    // 4. Send Email via EmailJS
    emailjs.send(EMAILJS_SERVICE_ID, EMAILJS_TEMPLATE_ID, templateParams)
      .then(function (response) {
        console.log('EMAILJS SUCCESS!', response.status, response.text);

        // Reset Button UI
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = originalBtnHtml;
        }

        // Reset Form Fields
        form.reset();

        // Show SweetAlert Success Alert
        if (typeof Swal !== 'undefined') {
          Swal.fire({
            icon: 'success',
            title: 'Message Sent Successfully!',
            text: 'Thank you for reaching out. We have received your message and will respond shortly.',
            confirmButtonColor: '#10b981',
            timer: 5000,
            timerProgressBar: true
          });
        } else {
          alert('Thank you! Your message has been sent successfully.');
        }
      })
      .catch(function (error) {
        console.error('EMAILJS FAILED...', error);

        // Reset Button UI
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = originalBtnHtml;
        }

        // Show SweetAlert Error Alert
        if (typeof Swal !== 'undefined') {
          Swal.fire({
            icon: 'error',
            title: 'Failed to Send Message',
            text: (error && error.text) ? error.text : 'Something went wrong while sending your message. Please try again or contact us directly.',
            confirmButtonColor: '#ef4444'
          });
        } else {
          alert('Failed to send message. Please try again.');
        }
      });
  }
})();
