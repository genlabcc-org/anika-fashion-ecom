import { supabase } from '../lib/supabase';

export const authService = {
  /**
   * Retrieves the current user session.
   * @returns {Promise<{ session: any }>}
   */
  async getSession() {
    const { data: { session }, error } = await supabase.auth.getSession();
    if (error) throw error;
    return session;
  },

  /**
   * Retrieves the currently logged-in user.
   * @returns {Promise<{ user: any }>}
   */
  async getUser() {
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error) throw error;
    return user;
  },

  /**
   * Normalizes a mobile number into E.164 format (defaulting 10-digit Indian numbers to +91).
   * @param {string} phone
   * @returns {string|null}
   */
  normalizeWhatsAppPhone(phone) {
    if (!phone) return null;
    const trimmed = String(phone).trim();
    const digits = trimmed.replace(/\D/g, '');
    if (!digits) return null;
    if (digits.length === 10) return `+91${digits}`;
    if (digits.length === 11 && digits.startsWith('0')) return `+91${digits.slice(1)}`;
    if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
    if (trimmed.startsWith('+') && digits.length >= 10 && digits.length <= 15) return `+${digits}`;
    if (digits.length >= 11 && digits.length <= 15) return `+${digits}`;
    return null;
  },

  /**
   * Formats an E.164 WhatsApp phone number for readable UI display.
   * @param {string} phone
   * @returns {string}
   */
  formatWhatsAppPhoneDisplay(phone) {
    const e164 = this.normalizeWhatsAppPhone(phone);
    if (!e164) return phone || '';
    const digits = e164.replace(/\D/g, '');
    if (digits.length === 12 && digits.startsWith('91')) {
      return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
    }
    return e164;
  },

  /**
   * Sends a sign-in/verification OTP code via WhatsApp (Supabase Send SMS Auth Hook).
   * @param {string} phone
   * @param {object} [options]
   * @returns {Promise<string>} Normalized E.164 phone number
   */
  async signInWithPhoneOtp(phone, options = {}) {
    const e164 = this.normalizeWhatsAppPhone(phone);
    if (!e164) {
      throw new Error('Please enter a valid 10-digit WhatsApp number.');
    }
    const { error } = await supabase.auth.signInWithOtp({
      phone: e164,
      options: {
        channel: 'sms',
        ...options,
      },
    });
    if (error) throw error;
    return e164;
  },

  /**
   * Verifies a WhatsApp OTP verification code and logs the user in.
   * @param {string} phone
   * @param {string} token
   * @returns {Promise<any>}
   */
  async verifyPhoneOtp(phone, token) {
    const e164 = this.normalizeWhatsAppPhone(phone);
    if (!e164) {
      throw new Error('Invalid WhatsApp number.');
    }
    const { data, error } = await supabase.auth.verifyOtp({
      phone: e164,
      token,
      type: 'sms',
    });
    if (error) throw error;
    return data;
  },

  /**
   * Checks if a user exists in auth.users by normalized phone number.
   * @param {string} phone
   * @returns {Promise<boolean>}
   */
  async checkPhoneExists(phone) {
    const e164 = this.normalizeWhatsAppPhone(phone);
    if (!e164) return false;
    const { data, error } = await supabase.rpc('check_phone_exists', {
      phone_to_check: e164,
    });
    if (error) throw error;
    return Boolean(data);
  },

  /**
   * Starts WhatsApp OTP login/signup while resolving existing Email+Profile accounts
   * that already own the phone number (avoiding duplicate auth.users accounts).
   * @param {string} phone
   * @param {{ allowCreate?: boolean }} [options]
   * @returns {Promise<{ phone: string, flow: 'sms'|'link_email', maskedEmail?: string }>}
   */
  async startWhatsAppOtp(phone, { allowCreate = false } = {}) {
    const e164 = this.normalizeWhatsAppPhone(phone);
    if (!e164) {
      throw new Error('Please enter a valid 10-digit WhatsApp number.');
    }

    const { data, error } = await supabase.functions.invoke('whatsapp-link-auth', {
      body: { action: 'prepare', phone: e164 },
    });

    if (!error && data) {
      if (data.success === false) {
        throw new Error(data.error || 'Failed to send WhatsApp OTP.');
      }
      if (data.status === 'link_otp_sent') {
        return {
          phone: e164,
          flow: 'link_email',
          maskedEmail: data.maskedEmail || '',
        };
      }
      if (data.status === 'phone_exists') {
        await this.signInWithPhoneOtp(e164, { shouldCreateUser: allowCreate });
        return { phone: e164, flow: 'sms' };
      }
      if (data.status === 'not_found') {
        if (!allowCreate) {
          throw new Error('WHATSAPP_NOT_FOUND');
        }
        await this.signInWithPhoneOtp(e164, { shouldCreateUser: true });
        return { phone: e164, flow: 'sms' };
      }
    }

    // Fallback when whatsapp-link-auth isn't deployed yet
    if (!allowCreate) {
      let exists = true;
      try {
        exists = await this.checkPhoneExists(e164);
      } catch (_) {
        exists = true;
      }
      if (!exists) {
        throw new Error('WHATSAPP_NOT_FOUND');
      }
    }

    await this.signInWithPhoneOtp(e164, { shouldCreateUser: allowCreate });
    return { phone: e164, flow: 'sms' };
  },

  /**
   * Resends a WhatsApp OTP for linking an existing email+phone account.
   * @param {string} phone
   * @returns {Promise<{ maskedEmail?: string }>}
   */
  async resendWhatsAppLinkOtp(phone) {
    const e164 = this.normalizeWhatsAppPhone(phone);
    if (!e164) throw new Error('Invalid WhatsApp number.');

    const { data, error } = await supabase.functions.invoke('whatsapp-link-auth', {
      body: { action: 'send_link_otp', phone: e164 },
    });

    if (error) throw new Error(error.message || 'Failed to resend WhatsApp OTP.');
    if (!data?.success) throw new Error(data?.error || 'Failed to resend WhatsApp OTP.');
    return { maskedEmail: data.maskedEmail || '' };
  },

  /**
   * Verifies a WhatsApp OTP for an existing email+phone account, links the phone
   * to auth.users.phone on the server, and applies the returned session locally.
   * @param {string} phone
   * @param {string} token
   * @returns {Promise<any>}
   */
  async verifyWhatsAppLinkOtp(phone, token) {
    const e164 = this.normalizeWhatsAppPhone(phone);
    if (!e164) throw new Error('Invalid WhatsApp number.');

    const { data, error } = await supabase.functions.invoke('whatsapp-link-auth', {
      body: { action: 'verify_link_otp', phone: e164, token },
    });

    if (error) throw new Error(error.message || 'Failed to verify OTP.');
    if (!data?.success || !data?.session?.access_token || !data?.session?.refresh_token) {
      throw new Error(data?.error || 'Invalid or expired OTP.');
    }

    const { data: sessionData, error: sessionErr } = await supabase.auth.setSession({
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
    });
    if (sessionErr) throw sessionErr;
    return sessionData;
  },

  /**
   * Sends a sign-in/verification OTP code to the provided email.
   * @param {string} email 
   * @param {object} [options]
   * @returns {Promise<void>}
   */
  async signInWithOtp(email, options = {}) {
    const { error } = await supabase.auth.signInWithOtp({ email, options });
    if (error) throw error;
  },

  /**
   * Verifies the OTP verification code and logs the user in.
   * @param {string} email 
   * @param {string} token 
   * @param {string} [type='email'] 
   * @returns {Promise<any>}
   */
  async verifyOtp(email, token, type = 'email') {
    const { data, error } = await supabase.auth.verifyOtp({
      email,
      token,
      type
    });
    if (error) throw error;
    return data;
  },

  /**
   * Updates user profile attributes or credentials.
   * @param {object} attributes 
   * @returns {Promise<any>}
   */
  async updateUser(attributes) {
    const { data, error } = await supabase.auth.updateUser(attributes);
    if (error) throw error;
    return data;
  },

  /**
   * Refreshes the current authentication session.
   * @returns {Promise<any>}
   */
  async refreshSession() {
    const { data, error } = await supabase.auth.refreshSession();
    if (error) throw error;
    return data;
  },

  /**
   * Logs out the active user session.
   * @returns {Promise<void>}
   */
  async signOut() {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  },

  /**
   * Checks if a user profile exists in auth.users by email.
   * @param {string} email 
   * @returns {Promise<boolean>}
   */
  async checkUserExists(email) {
    const { data, error } = await supabase.rpc("check_user_exists", {
      email_to_check: email,
    });
    if (error) throw error;
    return data;
  },

  /**
   * Checks if a user is registered as an admin.
   * @param {string} userId 
   * @returns {Promise<any>}
   */
  async checkAdminUser(userId) {
    const { data, error } = await supabase
      .from("admin_users")
      .select("role")
      .eq("id", userId)
      .maybeSingle();
    if (error) throw error;
    return data;
  },

  /**
   * Subscribes to changes in authentication state.
   * @param {function} callback 
   * @returns {{ unsubscribe: function }}
   */
  onAuthStateChange(callback) {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(callback);
    return subscription;
  },

  /**
   * Deletes the currently logged-in user account via public RPC.
   * @returns {Promise<void>}
   */
  async deleteAccount() {
    const { error } = await supabase.rpc("delete_own_user");
    if (error) throw error;
  }
};
