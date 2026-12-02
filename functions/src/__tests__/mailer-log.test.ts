import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const { addMock, collectionMock, transportSendMailMock, createTransportMock, serverTimestampMock } = vi.hoisted(() => ({
  addMock: vi.fn(),
  collectionMock: vi.fn(),
  transportSendMailMock: vi.fn(),
  createTransportMock: vi.fn(),
  serverTimestampMock: vi.fn(() => "SERVER_TIMESTAMP_SENTINEL"),
}));

vi.mock("firebase-admin/firestore", () => ({
  FieldValue: {
    serverTimestamp: serverTimestampMock,
  },
}));

// Deliberately omit admin.firestore.FieldValue to match the production runtime
// where admin.firestore.FieldValue is undefined (W11 regression guard).
vi.mock("firebase-admin", () => ({
  firestore: () => ({
    collection: collectionMock,
  }),
}));

vi.mock("nodemailer", () => ({
  createTransport: createTransportMock,
}));

import { sendMail } from "../mailer";

describe("sendMail emailLog recording (W11)", () => {
  const savedEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.SMTP_HOST = "smtp.example.com";
    process.env.SMTP_USER = "sender@example.com";
    process.env.SMTP_PASS = "app-password";
    process.env.SMTP_FROM = "PreSift <sender@example.com>";
    delete process.env.PILOT_DAILY_CAP;

    addMock.mockResolvedValue({ id: "log_1" });
    collectionMock.mockReturnValue({ add: addMock });
    transportSendMailMock.mockResolvedValue({ messageId: "<msg-123@example.com>" });
    createTransportMock.mockReturnValue({ sendMail: transportSendMailMock });
  });

  afterEach(() => {
    process.env = { ...savedEnv };
  });

  it("writes emailLog with FieldValue.serverTimestamp createdAt and does not throw", async () => {
    // Arrange
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    // Act
    const result = await sendMail({
      to: "candidate@example.com",
      subject: "Assessment invitation",
      text: "Hello",
      kind: "invite",
      lang: "el",
      purpose: "hire",
      candidateId: "cand_1",
      recruiterId: "rec_1",
    });

    // Assert
    expect(result).toEqual({ status: "sent", messageId: "<msg-123@example.com>" });
    expect(collectionMock).toHaveBeenCalledWith("emailLog");
    expect(serverTimestampMock).toHaveBeenCalledTimes(1);
    expect(addMock).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "candidate@example.com",
        kind: "invite",
        purpose: "hire",
        lang: "el",
        subject: "Assessment invitation",
        status: "sent",
        reason: null,
        error: null,
        messageId: "<msg-123@example.com>",
        candidateId: "cand_1",
        recruiterId: "rec_1",
        createdAt: "SERVER_TIMESTAMP_SENTINEL",
      })
    );
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("records null defaults for omitted optional metadata fields", async () => {
    // Arrange
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    // Act
    const result = await sendMail({
      to: "minimal@example.com",
      subject: "Hello",
      text: "Body",
      kind: "other",
    });

    // Assert
    expect(result.status).toBe("sent");
    expect(addMock).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "minimal@example.com",
        purpose: "hire",
        lang: null,
        candidateId: null,
        recruiterId: null,
        createdAt: "SERVER_TIMESTAMP_SENTINEL",
      })
    );
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("never breaks the send path if emailLog write fails", async () => {
    // Arrange
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    addMock.mockRejectedValueOnce(new Error("Firestore unavailable"));

    // Act
    const result = await sendMail({
      to: "resilient@example.com",
      subject: "Subject",
      text: "Body",
      kind: "result",
    });

    // Assert
    expect(result).toEqual({ status: "sent", messageId: "<msg-123@example.com>" });
    expect(errorSpy).toHaveBeenCalledWith("emailLog write failed", expect.any(Error));
    errorSpy.mockRestore();
  });
});
