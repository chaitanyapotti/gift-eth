import "dotenv/config";

import axios from "axios";
import inquirer from "inquirer";
import { type Address, createPublicClient, createWalletClient, http, isAddress, parseEther, stringToHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { mainnet } from "viem/chains";

interface Web3AuthLookupResponse {
  data: {
    walletAddress?: string;
  };
  error?: {
    message: string;
  };
  success: boolean;
}

/**
 * Looks up Ethereum address from email using Web3Auth lookup API
 * Tries multiple possible API endpoints
 */
async function lookupAddressFromEmail(email: string): Promise<string> {
  const endpoint = new URL("https://api.web3auth.io/lookup-service");
  endpoint.searchParams.set("web3AuthNetwork", "mainnet");
  endpoint.searchParams.set("verifier", "google");
  endpoint.searchParams.set("verifierId", email);
  endpoint.searchParams.set("clientId", "YOUR_CLIENT_ID");

  try {
    const response = await axios.get<Web3AuthLookupResponse>(endpoint.href);

    // Check various possible response formats
    if (response.data.success && response.data.data.walletAddress) {
      return response.data.data.walletAddress;
    }

    if (response.data.success === false && response.data.error) {
      throw new Error(`Web3Auth lookup error: ${response.data.error.message}`);
    }

    // If we get here, the response format is unexpected
    throw new Error("Unexpected response format from Web3Auth lookup API");
  } catch (error: unknown) {
    throw new Error(
      `Failed to lookup address from Web3Auth for email: ${email}. ` +
        `Please verify that the email is registered with Web3Auth and check the API endpoint. ` +
        `Last error: ${error instanceof Error ? error.message : "Unknown error"}`
    );
  }
}

/**
 * Sends Ethereum transaction with custom message in data parameter
 */
async function sendEthWithMessage(privateKey: `0x${string}`, toAddress: Address, message: string, amount: string): Promise<string> {
  try {
    // Create account from private key
    const account = privateKeyToAccount(privateKey);

    // Get Infura project ID from environment
    const infuraProjectId = process.env.YOUR_INFURA_PROJECT_ID;
    if (!infuraProjectId) {
      throw new Error("YOUR_INFURA_PROJECT_ID is not set in .env file");
    }

    const rpcUrl = `https://mainnet.infura.io/v3/${infuraProjectId}`;

    // Create wallet client connected to Ethereum mainnet
    const walletClient = createWalletClient({
      account,
      chain: mainnet,
      transport: http(rpcUrl),
    });

    // Create public client for reading transaction receipts
    const publicClient = createPublicClient({
      chain: mainnet,
      transport: http(rpcUrl),
    });

    // Encode the message as hex data
    const messageData = stringToHex(message);

    // Send transaction
    console.log(`\nSending ${amount} ETH to ${toAddress}...`);
    console.log(`Message: ${message}`);
    console.log(`From address: ${account.address}`);

    const hash = await walletClient.sendTransaction({
      to: toAddress,
      value: parseEther(amount),
      data: messageData,
    });

    console.log(`\nTransaction sent! Hash: ${hash}`);
    console.log(`Waiting for confirmation...`);

    // Wait for transaction to be mined
    const receipt = await publicClient.waitForTransactionReceipt({ hash });

    console.log(`\n✅ Transaction confirmed!`);
    console.log(`Block number: ${receipt.blockNumber}`);
    console.log(`Gas used: ${receipt.gasUsed.toString()}`);
    console.log(`View on Etherscan: https://etherscan.io/tx/${hash}`);

    return hash;
  } catch (error: unknown) {
    if (error instanceof Error && (error.message?.includes("insufficient funds") || error.message?.includes("balance"))) {
      throw new Error("Insufficient funds to send transaction");
    } else if (error instanceof Error && (error.message?.includes("invalid") || error.message?.includes("Invalid"))) {
      throw new Error("Invalid private key or address format");
    } else {
      throw new Error(`Failed to send transaction: ${error instanceof Error ? error.message : "Unknown error"}`);
    }
  }
}

/**
 * Main function
 */
async function main() {
  console.log("🎁 Gift ETH - Send Ethereum with a custom message\n");

  try {
    // Read private key from environment
    const privateKey = process.env.PRIVATE_KEY;
    if (!privateKey) {
      throw new Error("PRIVATE_KEY is not set in .env file");
    }

    // Validate and format private key
    const formattedPrivateKey = privateKey.startsWith("0x") ? (privateKey as `0x${string}`) : (`0x${privateKey}` as `0x${string}`);

    // Validate private key format
    if (formattedPrivateKey.length !== 66) {
      throw new Error("PRIVATE_KEY must be 64 hex characters (66 with 0x prefix)");
    }

    // Get inputs from CLI
    const answers = await inquirer.prompt<{ emailOrAddress: string; message: string; amount: string }>([
      {
        type: "input",
        name: "emailOrAddress",
        message: "Enter recipient email or Ethereum address:",
        validate: (input: string) => {
          const trimmed = input.trim();
          if (isAddress(trimmed)) return true;
          const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
          return emailRegex.test(trimmed) || "Please enter a valid email or Ethereum address (0x...)";
        },
      },
      {
        type: "input",
        name: "message",
        message: "Enter custom message to include in transaction:",
        validate: (input: string) => {
          return input.length > 0 || "Message cannot be empty";
        },
      },
      {
        type: "input",
        name: "amount",
        message: "Enter amount of ETH to send:",
        default: "0.001",
        validate: (input: string) => {
          const amount = parseFloat(input);
          if (isNaN(amount) || amount <= 0) {
            return "Please enter a valid positive number";
          }
          return true;
        },
      },
    ]);

    const { emailOrAddress, message, amount } = answers;
    const input = emailOrAddress.trim();

    // Use address directly if provided; otherwise lookup from email
    let recipientAddress: string;
    if (isAddress(input)) {
      recipientAddress = input;
      console.log(`\n✅ Using address: ${recipientAddress}`);
    } else {
      console.log(`\n🔍 Looking up Ethereum address for ${input}...`);
      recipientAddress = await lookupAddressFromEmail(input);
      console.log(`✅ Found address: ${recipientAddress}`);
    }

    // Send transaction
    await sendEthWithMessage(formattedPrivateKey, recipientAddress as Address, message, amount);
  } catch (error: unknown) {
    console.error(`\n❌ Error: ${error instanceof Error ? error.message : "Unknown error"}`);
    process.exit(1);
  }
}

// Run the script
main();
