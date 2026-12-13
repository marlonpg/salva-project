package com.salva.project.backend.domain;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * Something the system checks on its own and turns into pending messages in Notificações.
 * The set of routines is fixed (see {@link Code}); the team turns them on/off and tunes them.
 */
@Entity
@Table(name = "routine")
public class Routine {

	public enum Code {
		/** On the 1st: asks each team member for their nota fiscal of last month. */
		INVOICE_REQUESTS,
		/** Lots expiring within `threshold` days (or already expired) that still have stock. */
		STOCK_EXPIRING,
		/** Medications whose available stock is at or below `threshold`. */
		STOCK_LOW,
		/** Clients with a payment pending for more than `threshold` days after the transport. */
		PAYMENT_OVERDUE,
		/** Transports done more than `threshold` days ago whose team is not marked as paid. */
		TEAM_TO_PAY
	}

	public enum Frequency {
		DAILY,
		/** Mondays. */
		WEEKLY,
		/** The 1st of the month. */
		MONTHLY
	}

	@Id
	@Enumerated(EnumType.STRING)
	@Column(length = 40)
	private Code code;

	@Column(nullable = false)
	private boolean enabled;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 16)
	private Frequency frequency;

	private Integer threshold;

	/** Who gets internal alerts (stock); empty = the system admins. */
	@Column(length = 255)
	private String recipient;

	@Column(name = "last_run_at")
	private Instant lastRunAt;

	@Column(name = "last_result", length = 500)
	private String lastResult;

	public Code getCode() { return code; }
	public void setCode(Code code) { this.code = code; }
	public boolean isEnabled() { return enabled; }
	public void setEnabled(boolean enabled) { this.enabled = enabled; }
	public Frequency getFrequency() { return frequency; }
	public void setFrequency(Frequency frequency) { this.frequency = frequency; }
	public Integer getThreshold() { return threshold; }
	public void setThreshold(Integer threshold) { this.threshold = threshold; }
	public String getRecipient() { return recipient; }
	public void setRecipient(String recipient) { this.recipient = recipient; }
	public Instant getLastRunAt() { return lastRunAt; }
	public void setLastRunAt(Instant lastRunAt) { this.lastRunAt = lastRunAt; }
	public String getLastResult() { return lastResult; }
	public void setLastResult(String lastResult) { this.lastResult = lastResult; }
}
