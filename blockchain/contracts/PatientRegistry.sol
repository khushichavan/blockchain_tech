// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

contract PatientRegistry {
    struct Record {
        bytes32 hash;
        uint256 timestamp;
        address addedBy;
        bool exists;
    }

    mapping(string => Record) private records;

    event RecordAdded(
        string indexed recordId,
        bytes32 indexed recordHash,
        address indexed addedBy,
        uint256 timestamp
    );

    function addRecord(string calldata recordId, bytes32 recordHash) external {
        require(bytes(recordId).length > 0, "Record ID required");
        require(recordHash != bytes32(0), "Record hash required");
        require(!records[recordId].exists, "Record already exists");

        records[recordId] = Record({
            hash: recordHash,
            timestamp: block.timestamp,
            addedBy: msg.sender,
            exists: true
        });

        emit RecordAdded(recordId, recordHash, msg.sender, block.timestamp);
    }

    function verifyRecord(string calldata recordId, bytes32 recordHash) external view returns (bool) {
        Record memory record = records[recordId];
        return record.exists && record.hash == recordHash;
    }

    function getRecord(string calldata recordId)
        external
        view
        returns (bytes32 hash, uint256 timestamp, address addedBy, bool exists)
    {
        Record memory record = records[recordId];
        return (record.hash, record.timestamp, record.addedBy, record.exists);
    }
}
