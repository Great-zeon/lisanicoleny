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
  // CONFIGURATION: Public Client Identifiers Only
  // ==========================================
  const EMAILJS_PUBLIC_KEY = "Oj8xg8e_A9lfIh9eK";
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
      submitBtn.innerHTML = `<span class="emailjs-spinner" aria-hidden="true"></span> Sending…`;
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

        // Remove any existing alerts
        const existingAlert = form.querySelector('.form-status-alert');
        if (existingAlert) existingAlert.remove();

        // Create and insert inline success message
        const successAlert = document.createElement('div');
        successAlert.className = 'form-status-alert alert alert-success';
        successAlert.setAttribute('role', 'status');
        successAlert.setAttribute('aria-live', 'polite');
        successAlert.style.cssText = 'background: #e8f5e9; color: #1b5e20; border: 1px solid #c8e6c9; padding: 16px; border-radius: 6px; margin-bottom: 20px; font-weight: 500; font-size: 15px;';
        successAlert.innerHTML = '<i class="ri-checkbox-circle-line" aria-hidden="true" style="font-size: 18px; vertical-align: middle; margin-right: 6px;"></i> <strong>Thank you!</strong> Your message has been sent successfully. Lisa Nicole will review your inquiry and get back to you shortly.';
        form.insertBefore(successAlert, form.firstChild);

        // Show SweetAlert Success Alert if available
        if (typeof Swal !== 'undefined') {
          Swal.fire({
            icon: 'success',
            title: 'Message Sent Successfully!',
            text: 'Thank you for reaching out. We have received your message and will respond shortly.',
            confirmButtonColor: '#10b981',
            timer: 5000,
            timerProgressBar: true
          });
        }
      })
      .catch(function (error) {
        console.error('EMAILJS FAILED...', error);

        // Reset Button UI
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = originalBtnHtml;
        }

        // Remove any existing alerts
        const existingAlert = form.querySelector('.form-status-alert');
        if (existingAlert) existingAlert.remove();

        // Create and insert inline error message
        const errorAlert = document.createElement('div');
        errorAlert.className = 'form-status-alert alert alert-danger';
        errorAlert.setAttribute('role', 'alert');
        errorAlert.setAttribute('aria-live', 'assertive');
        errorAlert.style.cssText = 'background: #ffebee; color: #b71c1c; border: 1px solid #ffcdd2; padding: 16px; border-radius: 6px; margin-bottom: 20px; font-weight: 500; font-size: 15px;';
        errorAlert.innerHTML = '<i class="ri-error-warning-line" aria-hidden="true" style="font-size: 18px; vertical-align: middle; margin-right: 6px;"></i> <strong>Unable to send message:</strong> Something went wrong. Please check your connection or contact us directly at <a href="mailto:Lisanicolenyllc@gmail.com" style="color: #b71c1c; text-decoration: underline;">Lisanicolenyllc@gmail.com</a> or <a href="https://calendly.com/lisanicolenyllc/30min" style="color: #b71c1c; text-decoration: underline;">schedule a consultation</a>.';
        form.insertBefore(errorAlert, form.firstChild);

        // Show SweetAlert Error Alert if available
        if (typeof Swal !== 'undefined') {
          Swal.fire({
            icon: 'error',
            title: 'Failed to Send Message',
            text: (error && error.text) ? error.text : 'Something went wrong while sending your message. Please try again or contact us directly.',
            confirmButtonColor: '#ef4444'
          });
        }
      });
  }
})();
